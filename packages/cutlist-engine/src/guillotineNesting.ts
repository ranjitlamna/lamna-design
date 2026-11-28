import { planSawStrips, rearrangeSawStrips, sawLayoutError } from './guillotineCutPlan.js';
import type { CutlistRow } from './types.js';
import {
  MAXRECTS_GUILLOTINE_ALGORITHM_ID,
  packCutlistRowsMaxRects,
  type MaxRectsNestRuntimeOptions,
} from './maxRectsNestBridge.js';
import { buildBookMatchStackMeta, type BookMatchStackMeta } from './bookMatchStacking.js';
import { applyDestackOrder } from './destackOrder.js';
import { pickBeamSearchCandidate } from './guillotineBeamSearch.js';
import { buildStackingMeta } from './stackedBoards.js';
import { mergeOffcutBoards, remainingRowsAfterPlaced, type OffcutBoardSpec } from './offcutLibrary.js';
import { cutlistRowKey, nestPanelId, rowKeyFromNestPanelId } from './cutlistRowKey.js';
import { stampNestBoardIds } from './nestBoardId.js';
import {
  type BoardSpec,
  type BoardLayout,
  type NestPanel,
  type NestingResult,
  type NestingSummary,
  type PlacedRect,
  type RemnantHint,
} from './nesting.js';

/** Beam = strict rip + crosscut. Panel = head cuts allowed before rips. */
export type GuillotineMachine = 'beam-saw' | 'panel-saw';

export const GUILLOTINE_ALGORITHM_ID = MAXRECTS_GUILLOTINE_ALGORITHM_ID;
/** @deprecated Strip-only algorithm id; retained for API compatibility checks. */
export const GUILLOTINE_STRIP_ALGORITHM_ID = 'guillotine-strip@1';

export interface GuillotineCut {
  /** 1-based cut order on this sheet. */
  cutNumber: number;
  /** 1 = rip (full-length), 2 = crosscut (strip width), 3 = head (panel-saw only). */
  stage: 1 | 2 | 3;
  /** Cut line orientation: `y` = rip/head (line parallel to length axis), `x` = crosscut. */
  axis: 'x' | 'y';
  /** Offset mm along the axis perpendicular to the cut line. */
  positionMm: number;
  /** Distance from the board origin along the cut line to the start of the stroke. */
  startMm?: number;
  /** Span of the cut line in mm. */
  lengthMm: number;
  /** Panel ids fully released by this cut (may be empty for waste-separating cuts). */
  releasesPanelIds: string[];
}

export interface GuillotineBoardLayout extends BoardLayout {
  cuts: GuillotineCut[];
}

export interface GuillotineNestingResult extends NestingResult {
  algorithm: typeof GUILLOTINE_ALGORITHM_ID;
  machine: GuillotineMachine;
  boards: GuillotineBoardLayout[];
  /** Book-match veneer stacking hints when enabled (PROD-1232). */
  bookMatch?: BookMatchStackMeta;
  /** Offcut board ids consumed during this nest (PROD-1230). */
  offcutsUsed?: string[];
  /** CUT-EASE-C16 stack grouping (post-process; cuts unchanged). */
  stacking?: import('./stackedBoards.js').StackingMeta;
}

export interface GuillotineNestOptions {
  machine?: GuillotineMachine;
  /** Trim from each board edge before nesting, mm. Default 0. */
  trimMm?: number;
  /** Stock trim per edge (lamnaplus optimizer config). Default 5. */
  stockTrim?: number;
  partPadding?: number;
  rotation?: boolean;
  packingStrategy?: 'low-waste' | 'balanced' | 'easy-cutting' | 'auto';
  grainMatching?: boolean;
  /** Prefer these offcut boards before stock sheets (PROD-1230). */
  offcutBoards?: OffcutBoardSpec[];
  /** HO intelliOptimizer-style paired veneer stacking (PROD-1232). */
  bookMatchStacking?: boolean;
  /**
   * CUT-EASE-C16. Sheets of the same guillotine pattern cut as a stack.
   * Default 1 = one sheet per pass (today). Does not change cut geometry.
   */
  stackHeight?: number;
  /**
   * CUT-EASE-C18. Reorder boards so modules finish together. ≤0 = keep nest order.
   * Does not change cuts on a board.
   */
  maxOpenStacks?: number;
  /**
   * CUT-EASE-C17. When true, pick among low-waste / balanced / easy-cutting
   * guillotine candidates (fewer leftovers, then waste). Default false.
   */
  beamSearch?: boolean;
}

function expandCopies(rows: CutlistRow[]): NestPanel[] {
  const out: NestPanel[] = [];
  for (const r of rows) {
    for (let i = 0; i < r.copies; i++) {
      out.push({
        id: nestPanelId(r, i),
        panel: r.panel,
        width: r.width,
        length: r.length,
        material: r.material,
        thick: r.thick,
        grain: r.grain ?? 'none',
      });
    }
  }
  return out;
}

function buildSummary(boards: GuillotineBoardLayout[], unplaced: NestPanel[]): NestingSummary {
  let totalBoardAreaMm2 = 0;
  let totalPlacedAreaMm2 = 0;
  let placedRectCount = 0;
  for (const b of boards) {
    const a = b.board.width * b.board.length;
    totalBoardAreaMm2 += a;
    for (const r of b.placed) {
      totalPlacedAreaMm2 += r.cutLengthMm! * r.cutWidthMm!;
      placedRectCount += 1;
    }
  }
  return {
    sheetCount: boards.length,
    overallUtilization: totalBoardAreaMm2 > 0 ? totalPlacedAreaMm2 / totalBoardAreaMm2 : 0,
    totalBoardAreaMm2,
    totalPlacedAreaMm2,
    placedRectCount,
    unplacedPanelCount: unplaced.length,
  };
}

function applyShopFlow(result: GuillotineNestingResult, opts: GuillotineNestOptions): GuillotineNestingResult {
  const destacked = applyDestackOrder(result, opts.maxOpenStacks ?? 0);
  const boards = stampNestBoardIds(destacked.boards.map((b, index) => ({ ...b, index })));
  return {
    ...destacked,
    boards,
    stacking: buildStackingMeta({ ...destacked, boards }, opts.stackHeight ?? 1),
  };
}

export function nestPanelsGuillotine(
  rows: CutlistRow[],
  boards: BoardSpec[],
  opts: GuillotineNestOptions = {}
): GuillotineNestingResult {
  if (opts.beamSearch) {
    const strategies: Array<'low-waste' | 'balanced' | 'easy-cutting'> = [
      'low-waste',
      'balanced',
      'easy-cutting',
    ];
    const candidates = strategies.map((packingStrategy) =>
      nestPanelsGuillotineInner(rows, boards, { ...opts, packingStrategy, beamSearch: false }),
    );
    const picked = pickBeamSearchCandidate(candidates) ?? candidates[0]!;
    return applyShopFlow(picked, opts);
  }
  if (opts.packingStrategy === 'auto') {
    const strategies: Array<'low-waste' | 'balanced' | 'easy-cutting'> = [
      'low-waste',
      'balanced',
      'easy-cutting',
    ];
    let best: GuillotineNestingResult | null = null;
    for (const packingStrategy of strategies) {
      const candidate = nestPanelsGuillotineInner(rows, boards, { ...opts, packingStrategy });
      if (!best || candidate.summary.overallUtilization > best.summary.overallUtilization) {
        best = candidate;
      }
    }
    return applyShopFlow(best!, opts);
  }
  return applyShopFlow(nestPanelsGuillotineInner(rows, boards, opts), opts);
}

function applyBookMatchMirrorsToBoards(
  boards: GuillotineBoardLayout[],
  meta: BookMatchStackMeta,
  machine: GuillotineMachine,
): GuillotineBoardLayout[] {
  if (!meta.enabled || meta.mirrorSheetIndices.length === 0) return boards;
  return boards.map((layout, idx) => {
    if (!meta.mirrorSheetIndices.includes(idx) || idx === 0) return layout;
    const prev = boards[idx - 1];
    if (!prev || prev.board.material !== layout.board.material) return layout;
    const bw = layout.board.width;
    const mirrored = layout.placed.map(p => ({ ...p, y: bw - p.y - p.cutWidthMm! }));
    return { ...layout, placed: mirrored, ...planSawStrips(layout.board, mirrored, machine) };
  });
}

function nestPanelsGuillotineInner(
  rows: CutlistRow[],
  boards: BoardSpec[],
  opts: GuillotineNestOptions = {}
): GuillotineNestingResult {
  const machine = opts.machine ?? 'beam-saw';
  const stockTrim = Math.max(opts.stockTrim ?? 3, opts.trimMm ?? 0);
  const mergedBoards = mergeOffcutBoards(boards, opts.offcutBoards ?? []);
  const resolvedPackingStrategy =
    opts.packingStrategy === 'auto' ? 'low-waste' : (opts.packingStrategy ?? 'low-waste');
  const maxRectsOpts: MaxRectsNestRuntimeOptions = {
    stockTrim,
    partPadding: opts.partPadding ?? 0,
    rotation: opts.rotation ?? true,
    packingStrategy: resolvedPackingStrategy,
    grainMatching: opts.grainMatching ?? false,
    machine,
  };
  const result: GuillotineBoardLayout[] = [];
  const unplaced: NestPanel[] = [];
  const offcutsUsed: string[] = [];
  const sheetCountByMaterial = new Map<string, number>();

  const grouped = new Map<string, CutlistRow[]>();
  for (const row of rows) {
    const k = `${row.material}|${row.thick}`;
    const arr = grouped.get(k) ?? [];
    arr.push(row);
    grouped.set(k, arr);
  }

  for (const [key, groupRows] of grouped) {
    const { material, thick } = groupRows[0]!;
    const boardsForMaterial = mergedBoards.filter((b) => b.material === material && b.thick === thick);
    if (boardsForMaterial.length === 0) {
      unplaced.push(...expandCopies(groupRows));
      continue;
    }

    const offcutBoards = boardsForMaterial.filter((b) => b.isOffcut);
    const stockBoard = boardsForMaterial.find((b) => !b.isOffcut);
    let pendingRows = [...groupRows];
    let index = result.filter((b) => b.board.material === material && b.board.thick === thick).length;
    let sheetsForGroup = 0;

    const emittedCopies = new Map<string, number>();
    const emitSheets = (spec: OffcutBoardSpec | BoardSpec, singleOffcut: boolean) => {
      const board = { ...spec, kerf: spec.kerf ?? 4 };
      const { sheets } = packCutlistRowsMaxRects(pendingRows, board, maxRectsOpts);
      const emitted: PlacedRect[] = [];
      const publish = (parts: PlacedRect[]) => {
        const placed = parts.map(p => {
          const key = rowKeyFromNestPanelId(p.panelId)!;
          const copy = emittedCopies.get(key) ?? 0;
          emittedCopies.set(key, copy + 1);
          return { ...p, panelId: key + '::' + copy };
        });
        const plan = planSawStrips(board, placed, machine);
        const area = placed.reduce((sum, p) => sum + p.cutLengthMm! * p.cutWidthMm!, 0);
        result.push({ board, index: index++, placed, utilization: area / (board.length * board.width), ...plan });
        emitted.push(...placed);
        sheetsForGroup++;
      };
      let patterns = sheets.map(s => s.placed);
      try {
        for (const parts of patterns) planSawStrips(board, parts, machine);
      } catch (err) {
        if (opts.grainMatching) throw Error('Grain-matched pattern needs a verified saw sequence. ' + String(err));
        const original = patterns.flat();
        const padding = opts.partPadding ?? 0;
        patterns = rearrangeSawStrips(board, original, stockTrim, padding);
        if (opts.rotation !== false) {
          const freeGrain = new Set(pendingRows.filter(r => !r.grain || r.grain === 'none').map(cutlistRowKey));
          const broad = original.map(p => {
            if (!freeGrain.has(rowKeyFromNestPanelId(p.panelId)!) || p.cutLengthMm! >= p.cutWidthMm!
              || p.w + 2 * (stockTrim + padding) + board.kerf > board.width
              || p.h + 2 * (stockTrim + padding) + board.kerf > board.length) return p;
            return { ...p, w: p.h, h: p.w, cutLengthMm: p.cutWidthMm, cutWidthMm: p.cutLengthMm, rotated: !p.rotated,
              x: stockTrim + board.kerf + padding, y: stockTrim + board.kerf + padding };
          });
          const alternative = rearrangeSawStrips(board, broad, stockTrim, padding);
          if (alternative.length < patterns.length) patterns = alternative;
        }
      }
      for (const parts of patterns) {
        publish(parts);
        if (singleOffcut) break;
      }
      return emitted;
    };
    for (const spec of offcutBoards) {
      if (!pendingRows.length) break;
      const used = emitSheets(spec, true);
      if (used.length && spec.offcutId) offcutsUsed.push(spec.offcutId);
      pendingRows = remainingRowsAfterPlaced(pendingRows, used);
    }
    while (stockBoard && pendingRows.length) {
      const used = emitSheets(stockBoard, false);
      if (!used.length) break;
      pendingRows = remainingRowsAfterPlaced(pendingRows, used);
    }
    unplaced.push(...expandCopies(pendingRows).map(p => {
      const key = rowKeyFromNestPanelId(p.id)!;
      const copy = emittedCopies.get(key) ?? 0;
      emittedCopies.set(key, copy + 1);
      return { ...p, id: key + '::' + copy };
    }));

    sheetCountByMaterial.set(key, (sheetCountByMaterial.get(key) ?? 0) + sheetsForGroup);
  }

  const bookMatch = buildBookMatchStackMeta(
    rows,
    sheetCountByMaterial,
    Boolean(opts.bookMatchStacking && opts.grainMatching),
  );

  const boardsWithMirrors = applyBookMatchMirrorsToBoards(result, bookMatch, machine);

  return {
    algorithm: GUILLOTINE_ALGORITHM_ID,
    machine,
    boards: boardsWithMirrors,
    unplaced,
    summary: buildSummary(boardsWithMirrors, unplaced),
    bookMatch,
    offcutsUsed: offcutsUsed.length ? [...new Set(offcutsUsed)] : undefined,
  };
}

/** Manual pattern edit — rebuild strips/cuts from edited placements (CLE move mode). */
export function buildGuillotineLayoutFromPlacements(
  board: BoardSpec,
  placed: PlacedRect[],
  machine: GuillotineMachine,
  opts: { stockTrim?: number; trimMm?: number } = {},
): { layout: GuillotineBoardLayout; errors: string[] } {
  const trim = opts.trimMm ?? 0;
  const errors: string[] = [];
  let cuts: GuillotineCut[] = [];
  let remnants: RemnantHint[] = [];
  try {
    if (placed.some(p => p.x < trim || p.y < trim || p.x + (p.cutLengthMm ?? p.w) > board.length - trim
      || p.y + (p.cutWidthMm ?? p.h) > board.width - trim)) throw Error('Blank exceeds the trimmed stock.');
    ({ cuts, remnants } = planSawStrips(board, placed, machine));
  } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }
  const boardArea = board.width * board.length;
  const usedArea = placed.reduce((s, p) => s + (p.cutLengthMm ?? p.w) * (p.cutWidthMm ?? p.h), 0);
  const utilization = boardArea > 0 ? usedArea / boardArea : 0;

  const layout: GuillotineBoardLayout = {
    board,
    index: 0,
    placed,
    utilization,
    remnants,
    cuts,
  };

  return { layout, errors };
}

/** Validate guillotine cut geometry for tests and factory QA. */
export function validateGuillotineLayout(
  layout: GuillotineBoardLayout,
  machine: GuillotineMachine,
  _kerf = 4,
  _trimMm = 0,
  _opts: { skipStripChecks?: boolean; skipCutChecks?: boolean } = {},
): { valid: boolean; errors: string[] } {
  const error = sawLayoutError(layout, machine);
  return { valid: !error, errors: error ? [error] : [] };
}
