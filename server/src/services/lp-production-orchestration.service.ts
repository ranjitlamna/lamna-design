/**
 * Post-push production orchestration (B2.4): run Plus optimizer and persist
 * CutlistLayoutRun so the shop sees layouts without a separate Plus step.
 */
import type { CutlistRow } from '@lamna/types';
import type { BoardSpec } from '@lamna/parametric';
import { expandCutlistQtyForFactory } from '@lamna/parametric';
import {
  createProjectLayoutRun,
  listProjectLayoutRuns,
  listNestOffcuts,
  registerLayoutRunOffcuts,
  runOptimizerNest,
  type LpNestBoardLayout,
  type LpOffcutNestBoard,
} from './lamnaplus-cutlist.service.js';
import { logger } from '../logger.js';

const DEFAULT_SHEET = { width: 1220, length: 2440, kerf: 4 };

function boardSpecsForRows(rows: CutlistRow[]): BoardSpec[] {
  const keys = new Map<string, BoardSpec>();
  for (const r of rows) {
    const key = `${r.material}|${r.thick}`;
    if (!keys.has(key)) {
      keys.set(key, { material: r.material, thick: r.thick, ...DEFAULT_SHEET });
    }
  }
  return [...keys.values()];
}

function placedCutSize(p: LpNestBoardLayout['placed'][number]): { width: number; length: number } {
  // Optimizer JSON is engine space (`w` along length, `h` along width).
  // Older payloads already use `width` / `length`.
  return {
    width: p.width ?? p.h ?? 0,
    length: p.length ?? p.w ?? 0,
  };
}

function layoutBoardPayload(board: LpNestBoardLayout, sortOrder: number, materialKey: string) {
  const util = board.utilization ?? 0;
  return {
    sortOrder,
    boardCode: `A${sortOrder + 1}`,
    materialName: board.material,
    thickness: board.thick,
    grainDirection: 'none',
    boardWidth: board.width,
    boardLength: board.length,
    usableWidth: board.width - 2 * (board.kerf ?? 4),
    usableLength: board.length - 2 * (board.kerf ?? 4),
    stockTrimX: 0,
    stockTrimY: 0,
    kerf: board.kerf ?? 4,
    partPadding: 0,
    wastePercentage: (1 - util) * 100,
    efficiencyPercentage: util * 100,
    quantityInDiagram: 1,
    metadataJson: {
      materialKey,
      ...(Array.isArray(board.cuts) && board.cuts.length ? { guillotineCuts: board.cuts } : {}),
    },
    placements: board.placed.map((p, idx) => {
      const size = placedCutSize(p);
      return {
        partNumber: idx + 1,
        component: p.panel,
        description: p.panel,
        copies: 1,
        isRotated: !!p.rotated,
        rotation: p.rotated ? 90 : 0,
        finalCutWidth: size.width,
        finalCutLength: size.length,
        roughCutWidth: size.width,
        roughCutLength: size.length,
        posX: p.x,
        posY: p.y,
        banding: '0-0-0-0',
        info: '',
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
 * Best-effort — release succeeds even if this throws (logged, not propagated).
 */
export async function orchestrateProjectLayoutRun(
  token: string,
  projectId: number,
  rows: CutlistRow[],
  machine: 'beam-saw' | 'panel-saw' = 'beam-saw'
): Promise<OrchestrateLayoutResult | null> {
  if (rows.length === 0) return null;

  try {
    const existing = await listProjectLayoutRuns(token, projectId);
    const reused = existing.find((r) => r.source === 'lamna-design-release');
    if (reused) {
      return { layoutRunId: reused.id, algorithm: 'reused', boardCount: 0, machine };
    }
  } catch (err) {
    if (!(err instanceof Error) || !('status' in err) || (err as { status?: number }).status !== 404) {
      logger.warn({ err, projectId }, 'layout run lookup failed; creating a new run');
    }
  }

  const factoryRows = expandCutlistQtyForFactory(rows);
  const boardsByMaterial = new Map<string, CutlistRow[]>();
  for (const r of factoryRows) {
    const key = `${r.material}|${r.thick}`;
    const list = boardsByMaterial.get(key) ?? [];
    list.push(r);
    boardsByMaterial.set(key, list);
  }

  let offcuts: LpOffcutNestBoard[] = [];
  try {
    offcuts = await listNestOffcuts(token);
  } catch (err) {
    logger.warn({ err, projectId }, 'nest offcut library unavailable (stock boards only)');
  }

  const layoutBoards: ReturnType<typeof layoutBoardPayload>[] = [];
  let algorithm = 'guillotine-strip@1';
  let sortOrder = 0;

  for (const [materialKey, groupRows] of boardsByMaterial) {
    const boards = boardSpecsForRows(groupRows);
    const sample = groupRows[0];
    const offcutBoards = sample
      ? offcuts.filter((o) => o.material === sample.material && o.thick === sample.thick)
      : [];
    const nest = await runOptimizerNest(token, {
      rows: groupRows,
      boards,
      machine,
      ...(offcutBoards.length ? { offcutBoards } : {}),
    });
    algorithm = nest.algorithm ?? algorithm;
    for (const b of nest.boards) {
      layoutBoards.push(layoutBoardPayload(b, sortOrder++, materialKey));
    }
  }

  if (layoutBoards.length === 0) return null;

  const totalParts = factoryRows.reduce((s, r) => s + r.copies, 0);
  const avgEff =
    layoutBoards.reduce((s, b) => s + (b.efficiencyPercentage ?? 0), 0) / layoutBoards.length;

  const saved = await createProjectLayoutRun(token, {
    type: 'project',
    projectId,
    jobworkId: null,
    source: 'lamna-design-release',
    status: 'generated',
    algorithm,
    comparisonSource: 'design-handoff',
    configJson: { machine, sheet: DEFAULT_SHEET },
    summaryJson: { materialGroups: boardsByMaterial.size, boardsGenerated: layoutBoards.length },
    totalBoards: layoutBoards.length,
    totalParts,
    wastePercentage: 100 - avgEff,
    efficiencyPercentage: avgEff,
    boards: layoutBoards,
  });

  try {
    await registerLayoutRunOffcuts(token, saved.id);
  } catch (err) {
    logger.warn({ err, projectId, layoutRunId: saved.id }, 'layout-run offcut register skipped');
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
}

/** Swallow orchestration errors so release handoff is not blocked. */
export async function orchestrateProjectLayoutRunSafe(
  token: string,
  projectId: number,
  rows: CutlistRow[],
  machine: 'beam-saw' | 'panel-saw' = 'beam-saw'
): Promise<OrchestrateLayoutResult | null> {
  try {
    return await orchestrateProjectLayoutRun(token, projectId, rows, machine);
  } catch (err) {
    logger.warn({ err, projectId }, 'layout orchestration failed (release continues)');
    return null;
  }
}
