/**
 * Post-push production orchestration (B2.4): run Plus optimizer and persist
 * CutlistLayoutRun so the shop sees layouts without a separate Plus step.
 */
import { randomUUID } from 'node:crypto';
import type { CutlistRow } from '@lamna/types';
import type { BoardSpec } from '@lamna/parametric';
import { edgeBandPerEdge, issuedStockName, labelCutLines, sawLayoutError } from '@lamna/parametric';
import { computeLayoutRequirements, parseEdgeTape } from '@lamna/cutlist-engine';
import { expandCutlistQtyForFactory, factoryCopies } from '@lamna/parametric';
import {
  createProjectLayoutRun,
  deleteProjectLayoutRun,
  listEdgeBandingMasters,
  listProjectLayoutRuns,
  listMaterialsForProject,
  commitReservedOffcuts,
  listNestOffcuts,
  listReservedOffcutIds,
  releaseNestOffcutReservations,
  reserveNestOffcuts,
  runOptimizerNest,
  type LpNestBoardLayout,
  type LpOffcutNestBoard,
} from './lamnaplus-cutlist.service.js';
import { buildMaterialIndex, resolveLpMaterial } from './lp-material-sync.service.js';
import { resolveRowStock, unresolvedStockDescription } from '@lamna/parametric';
import { logger } from '../logger.js';

type FactoryPiece = { row: CutlistRow; copyId: string; partNumber: number };
const STOCK_TRIM_MM = 3;

function candidateOffcuts(
  offcuts: LpOffcutNestBoard[],
  sample: { material: string; thick: number },
  blocked: Set<string>,
  materialId?: number,
  exactFinish = false,
  laminateMasterId?: number,
): LpOffcutNestBoard[] {
  return offcuts.filter(board => {
    if (board.thick !== sample.thick) return false;
    if (exactFinish ? !materialId || !laminateMasterId || board.materialId !== materialId || board.laminateMasterId !== laminateMasterId || board.grainDirection !== 'none' :
      board.material !== sample.material || (board.materialId != null && board.materialId !== materialId)) return false;
    if (!board.offcutId || blocked.has(board.offcutId)) return false;
    if (board.status && board.status !== 'available') return false;
    return true;
  }).map(board => exactFinish ? { ...board, material: sample.material } : board);
}

export function placedCutSize(p: LpNestBoardLayout['placed'][number], row: CutlistRow, kerf: number) {
  if (p.cutWidthMm != null && p.cutLengthMm != null &&
      Number.isFinite(p.cutWidthMm) && Number.isFinite(p.cutLengthMm) &&
      p.cutWidthMm > 0 && p.cutLengthMm > 0) {
    return { width: p.cutWidthMm, length: p.cutLengthMm };
  }
  // Legacy rectangles can include the saw kerf. Resolve them against the
  // physical part before sending dimensions to Plus.
  const expected = labelCutLines(row).nestedCutMm;
  const width = p.width ?? p.h;
  const length = p.length ?? p.w;
  if (p.cutWidthMm == null && p.cutLengthMm == null && width != null && length != null) {
    const orientations = p.rotated
      ? [{ width: expected.length, length: expected.width }, expected]
      : [expected];
    for (const cut of orientations) {
      if (cut.width <= 0 || cut.length <= 0) continue;
      for (const allowance of [0, kerf]) {
        if (Math.abs(width - cut.width - allowance) < 0.001 &&
            Math.abs(length - cut.length - allowance) < 0.001) return cut;
      }
    }
  }
  throw new Error('Cannot verify the saw dimensions for ' + p.panelId + '. Regenerate the layout before issue.');
}

function layoutBoardPayload(board: LpNestBoardLayout, sortOrder: number, materialKey: string, pieces: Map<string, FactoryPiece>, materialHasGrain: boolean, materialId?: number, specifiedFinish?: string, laminateMasterId?: number) {
  const sheet = board.board ?? board;
  if (!(sheet.width > 0 && sheet.length > 0 && sheet.thick > 0 && sheet.material)) throw new Error('Optimizer returned a sheet without stock dimensions');
  const util = board.utilization ?? 0;
  return {
    sortOrder,
    boardCode: `A${sortOrder + 1}`,
    materialName: specifiedFinish ?? sheet.material,
    thickness: sheet.thick,
    grainDirection: materialHasGrain ? 'locked' : 'none',
    boardWidth: sheet.width,
    boardLength: sheet.length,
    usableWidth: sheet.width - (2 * STOCK_TRIM_MM + (sheet.kerf ?? 4)),
    usableLength: sheet.length - (2 * STOCK_TRIM_MM + (sheet.kerf ?? 4)),
    stockTrimX: STOCK_TRIM_MM,
    stockTrimY: STOCK_TRIM_MM,
    kerf: sheet.kerf ?? 4,
    partPadding: 0,
    wastePercentage: (1 - util) * 100,
    efficiencyPercentage: util * 100,
    quantityInDiagram: 1,
    metadataJson: {
      materialKey,
      materialId,
      ...(laminateMasterId && { laminateMasterId }),
      ...(Array.isArray(board.cuts) && board.cuts.length ? { guillotineCuts: board.cuts } : {}),
    },
    placements: board.placed.map((p) => {
      const piece = pieces.get(p.panelId);
      if (!piece) throw new Error('Optimizer returned an unknown or duplicate piece: ' + p.panelId);
      const { row, copyId } = piece;
      const size = placedCutSize(p, row, sheet.kerf ?? 4);
      pieces.delete(p.panelId);
      const edges = [row.f, row.b, row.l, row.r].map(v => /^(0|none|bare)?$/i.test(v.trim()) ? '0' : v.trim());
      return {
        partNumber: piece.partNumber,
        component: row.panel,
        description: row.panel,
        subAssembly: row.moduleId,
        copies: 1,
        isRotated: !!p.rotated,
        rotation: p.rotated ? 90 : 0,
        finalCutWidth: row.width,
        finalCutLength: row.length,
        roughCutWidth: size.width,
        roughCutLength: size.length,
        posX: p.y,
        posY: p.x,
        banding: edges.join('-'),
        metadataJson: { issuePiece: copyId, optimizerPiece: p.panelId, edges: { front: edges[0], back: edges[1], left: edges[2], right: edges[3] }, grain: row.grain },
        info: row.info,
      };
    }),
  };
}

export interface OrchestrateLayoutResult {
  layoutRunId: number;
  algorithm: string;
  boardCount: number;
  machine: 'beam-saw' | 'panel-saw';
  efficiencyPercentage?: number;
}

/**
 * Optimize production rows per material group and save one project layout run.
 * Reuse a layout only for the same pinned issue and complete set of pieces.
 */
export async function orchestrateProjectLayoutRun(
  token: string,
  projectId: number,
  rows: CutlistRow[],
  machine: 'beam-saw' | 'panel-saw' = 'beam-saw',
  issueKey?: string
): Promise<OrchestrateLayoutResult | null> {
  if (rows.length === 0) return null;

  let existing: Awaited<ReturnType<typeof listProjectLayoutRuns>> = [];
  let lookupFailed = false;
  try {
    existing = await listProjectLayoutRuns(token, projectId);
  } catch (err) {
    lookupFailed = true;
    if (!(err instanceof Error) || !('status' in err) || (err as { status?: number }).status !== 404) {
      logger.warn({ err, projectId }, 'layout run lookup failed; creating a new run');
    }
  }
  const ownerToken = issueKey;
  const reused = !lookupFailed && ownerToken
    ? existing.find((r) => r.source === 'lamna-design-release' && r.issueKey === ownerToken && r.sawReplayVersion === 1 && r.machine === machine && r.totalBoards > 0)
    : undefined;
  if (reused && ownerToken) {
    if (reused.reservedOffcutIds?.length) {
      const committed = await commitReservedOffcuts(token, reused.reservedOffcutIds, reused.id, ownerToken);
      if (committed.used.length !== reused.reservedOffcutIds.length || committed.mismatched.length) {
        try {
          await releaseNestOffcutReservations(token, reused.reservedOffcutIds, ownerToken);
        } catch (err) {
          logger.warn({ err, projectId }, 'offcut reservation release failed');
        }
        try {
          await deleteProjectLayoutRun(token, reused.id);
        } catch (err) {
          logger.warn({ err, projectId, layoutRunId: reused.id }, 'rejected layout run was not deleted');
        }
        throw new Error('Offcut reservation set does not match the owner');
      }
    }
    return { layoutRunId: reused.id, algorithm: 'reused', boardCount: reused.totalBoards, efficiencyPercentage: reused.efficiencyPercentage, machine };
  }
  if (!lookupFailed && issueKey) {
    try {
      const stranded = await listReservedOffcutIds(token, issueKey);
      if (stranded.length) await releaseNestOffcutReservations(token, stranded, issueKey);
    } catch (err) {
      logger.warn({ err, projectId }, 'stranded offcut reservation lookup failed');
    }
  }

  // The optimizer keys pieces by label and size. Give each source row its own
  // transport label so equal-sized pieces from different cabinets never merge.
  const factoryRows = expandCutlistQtyForFactory(rows).map((row, index) => ({ ...row, material: issuedStockName(row), panel: 'L' + (index + 1) }));
  const pieces = new Map<string, FactoryPiece>();
  for (const { row, rowIndex, index, copyId } of factoryCopies(rows)) {
    const transport = factoryRows[rowIndex]!;
    const key = [transport.panel, row.length, row.width, row.thick, transport.material].join('|');
    pieces.set(key + '::' + index, { row, copyId, partNumber: pieces.size + 1 });
  }
  const boardsByMaterial = new Map<string, { source: CutlistRow; items: CutlistRow[] }>();
  for (const [i, r] of factoryRows.entries()) {
    const source = rows[i]!;
    const key = JSON.stringify([
      source.material, source.stockCore, source.thick, source.stockSelection, source.finishCatalogue,
      source.panelMaterials?.outer?.id, source.panelMaterials?.inner?.id,
    ]);
    const group = boardsByMaterial.get(key) ?? { source, items: [] };
    group.items.push(r);
    boardsByMaterial.set(key, group);
  }

  let offcuts: LpOffcutNestBoard[] = [];
  try {
    offcuts = await listNestOffcuts(token);
  } catch (err) {
    logger.warn({ err, projectId }, 'nest offcut library unavailable (stock boards only)');
  }

  const stock = buildMaterialIndex(await listMaterialsForProject(token, projectId));
  const layoutBoards: ReturnType<typeof layoutBoardPayload>[] = [];
  let algorithm = 'guillotine-strip@1';
  let sortOrder = 0;
  const reservedOffcuts: string[] = [];
  const reservationToken = issueKey || randomUUID();
  let commitAttempted = false;
  const releaseHeld = async () => {
    if (!reservedOffcuts.length) return;
    try {
      await releaseNestOffcutReservations(token, reservedOffcuts, reservationToken);
    } catch (err) {
      logger.warn({ err, projectId }, 'offcut reservation release failed');
    }
  };

  try {
  for (const { source, items: groupRows } of boardsByMaterial.values()) {
    const sample = groupRows[0]!;
    const exactFinish = Boolean(source.finishCatalogue || source.panelMaterials?.outer || source.panelMaterials?.inner);
    const material = resolveRowStock(stock, source, projectId, resolveLpMaterial);
    if ((source.stockSelection || exactFinish) && !material) throw new Error(unresolvedStockDescription(source));
    // Plus formats the verified board as outer / inner CORE for its requirements report.
    const specifiedFinish = exactFinish ? material?.name : undefined;
    const materialKey = (specifiedFinish ?? sample.material) + '|' + sample.thick;
    const size = material?.boardSize?.match(/^(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)$/);
    if (!size || !(Number(size[1]) > 0 && Number(size[2]) > 0)) throw new Error('Invalid Plus board size for ' + materialKey);
    const boards: BoardSpec[] = [{ material: sample.material, thick: sample.thick, width: Number(size[1]), length: Number(size[2]), kerf: 4 }];
    // Specified stock does not take a remnant. A remnant is reserved only after the nest uses it.
    const blocked = new Set<string>();
    let nest: Awaited<ReturnType<typeof runOptimizerNest>> | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const offcutBoards = source.stockSelection || (exactFinish && material?.hasGrain !== false) ? [] :
        candidateOffcuts(offcuts, sample, blocked, material?.id, exactFinish, material?.laminateMasterId);
      nest = await runOptimizerNest(token, {
        rows: groupRows,
        stockTrim: STOCK_TRIM_MM,
        boards,
        machine,
        ...(offcutBoards.length ? { offcutBoards } : {}),
      });
      const offered = new Set(offcutBoards.map(board => board.offcutId).filter((id): id is string => Boolean(id)));
      const used = (nest.offcutsUsed ?? []).filter(id => offered.has(id));
      if (!used.length) break;
      const reservation = await reserveNestOffcuts(token, used, reservationToken);
      if (!reservation.unavailable.length) {
        reservedOffcuts.push(...reservation.reserved);
        break;
      }
      for (const id of reservation.unavailable) blocked.add(id);
      if (reservation.reserved.length) {
        try {
          await releaseNestOffcutReservations(token, reservation.reserved, reservationToken);
        } catch (err) {
          logger.warn({ err, projectId }, 'offcut reservation release failed');
          reservedOffcuts.push(...reservation.reserved);
        }
      }
      nest = undefined;
    }
    if (!nest) throw new Error('Offcut reserve failed. Replan the issue without the taken remnant.');
    if (nest.unplaced?.length) throw new Error('Optimizer left unplaced pieces for ' + materialKey);
    algorithm = nest.algorithm ?? algorithm;
    for (const b of nest.boards) {
      const problem = sawLayoutError(b, machine);
      if (problem) throw Error('Factory saw sequence failed stock replay. ' + problem);
      layoutBoards.push(layoutBoardPayload(b, sortOrder++, materialKey, pieces, material?.hasGrain === true, material?.id, specifiedFinish, material?.laminateMasterId));
    }
  }
  if (pieces.size) throw new Error(`Optimizer omitted ${pieces.size} physical pieces`);

  if (layoutBoards.length === 0) {
    await releaseHeld();
    return null;
  }

  const totalParts = factoryRows.reduce((s, r) => s + r.copies, 0);
  const avgEff =
    layoutBoards.reduce((s, b) => s + (b.efficiencyPercentage ?? 0), 0) / layoutBoards.length;
  const hasGaugeOnly = rows.some(row => [row.f, row.b, row.l, row.r].some(value => Number(value) > 0));
  const edgeMasters = hasGaugeOnly ? await listEdgeBandingMasters(token, projectId) : [];
  const purchaseRows = rows.map(row => {
    if (![row.f, row.b, row.l, row.r].some(value => Number(value) > 0)) return row;
    const material = resolveRowStock(stock, row, projectId, resolveLpMaterial);
    const master = edgeMasters.find(edge => edge.id === material?.edgeBandingMasterId);
    if (!master?.notation) throw new Error('Missing edge tape notation for ' + row.material);
    const expand = (value: string) => Number(value) > 0 ? master.notation + '*' + Number(value) + '*22' : value;
    return { ...row, f: expand(row.f), b: expand(row.b), l: expand(row.l), r: expand(row.r) };
  });
  const requirements = computeLayoutRequirements(layoutBoards.map(b => ({
    ...b, width: b.boardWidth, length: b.boardLength,
  })));
  const edgeLengths = new Map<string, number>();
  for (const line of Object.values(edgeBandPerEdge(purchaseRows)).flat()) {
    const spec = line.code.trim();
    edgeLengths.set(spec, (edgeLengths.get(spec) ?? 0) + line.lengthMm);
  }
  const metersByNotation = new Map<string, number>();
  for (const [spec, mm] of edgeLengths) {
    const notation = spec.split('*')[0]!;
    metersByNotation.set(notation, (metersByNotation.get(notation) ?? 0) + mm / 1000);
  }
  requirements.edgebanding = [...metersByNotation].map(([notation, meters]) => ({ notation, meters }));

  const saved = await createProjectLayoutRun(token, {
    type: 'project',
    projectId,
    jobworkId: null,
    source: 'lamna-design-release',
    status: 'generated',
    algorithm,
    comparisonSource: 'design-handoff',
    configJson: { machine, issueKey, reservedOffcutIds: reservedOffcuts, reservationToken, sawReplayVersion: 1, stockSource: 'plus-project-materials' },
    summaryJson: { materialGroups: boardsByMaterial.size, boardsGenerated: layoutBoards.length, boardRequirements: requirements },
    boardRequirements: requirements.boards.map(({ materialName, thickness, count, boardSize }) => {
      const [boardWidth, boardLength] = boardSize.split('x').map(Number);
      return { materialName, thickness, boardWidth, boardLength, boardsRequired: count };
    }),
    edgebandingRequirements: [...edgeLengths].map(([spec, totalLengthMm]) => {
      const parsed = parseEdgeTape(spec);
      if (!parsed.ok) throw new Error(parsed.reason);
      return {
        edgeCode: parsed.notation ?? String(parsed.gaugeMm),
        thickness: parsed.gaugeMm,
        width: parsed.widthMm ?? 22,
        totalLengthMm,
      };
    }),
    totalBoards: layoutBoards.length,
    totalParts,
    wastePercentage: 100 - avgEff,
    efficiencyPercentage: avgEff,
    boards: layoutBoards,
  });

  if (reservedOffcuts.length) {
    commitAttempted = true;
    const committed = await commitReservedOffcuts(token, reservedOffcuts, saved.id, reservationToken);
    if (committed.used.length !== reservedOffcuts.length || committed.mismatched.length) {
      commitAttempted = false;
      try {
        await deleteProjectLayoutRun(token, saved.id);
      } catch (err) {
        logger.warn({ err, projectId, layoutRunId: saved.id }, 'rejected layout run was not deleted');
      }
      throw new Error('Offcut reservation set does not match the owner');
    }
  }

  logger.info(
    { projectId, layoutRunId: saved.id, algorithm, boardCount: layoutBoards.length, machine },
    'production layout run orchestrated'
  );

  return {
    layoutRunId: saved.id,
    algorithm,
    boardCount: layoutBoards.length,
    machine,
    efficiencyPercentage: avgEff,
  };
  } catch (err) {
    if (!commitAttempted) await releaseHeld();
    throw err;
  }
}

/** A missing layout keeps the factory release pending for retry. */
export async function orchestrateProjectLayoutRunSafe(
  token: string,
  projectId: number,
  rows: CutlistRow[],
  machine: 'beam-saw' | 'panel-saw' = 'beam-saw',
  issueKey?: string
): Promise<OrchestrateLayoutResult | null> {
  try {
    return await orchestrateProjectLayoutRun(token, projectId, rows, machine, issueKey);
  } catch (err) {
    logger.warn({ err, projectId }, 'layout orchestration failed; issue remains pending');
    return null;
  }
}
