import type { CutlistRow } from './types.js';
import { nestPanelId } from './cutlistRowKey.js';
import { stampNestBoardIds } from './nestBoardId.js';

/**
 * Rectangle bin packer using the MAXRECTS-BSSF (Best Short Side Fit) heuristic.
 * Inputs and outputs are in millimetres.
 *
 * Canonical optimizer per ADR-0001: runtime execution lives in the lamnaplus
 * backend optimizer service; lamna-design consumes it via API. This module is
 * intentionally dependency-free and deterministic.
 */

export interface NestPanel {
  /** Stable panel id (one row per *copy*; expand `copies` upstream). */
  id: string;
  panel: string;
  width: number; // mm
  length: number; // mm
  material: string;
  thick: number;
  /** Optional grain axis. Constrains rotation. */
  grain?: 'length' | 'width' | 'none';
}

export interface BoardSpec {
  /** Material id; only matching panels are nested into this board. */
  material: string;
  thick: number;
  width: number; // mm
  length: number; // mm
  /** Saw kerf in mm. Default 4mm. */
  kerf?: number;
}

export interface PlacedRect {
  /** Physical saw blank along the diagram axes, excluding the kerf allowance. */
  cutLengthMm?: number;
  cutWidthMm?: number;
  panelId: string;
  panel: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

/** Usable off-cut on a sheet after nesting (axis-aligned free rectangle). */
export interface RemnantHint {
  x: number;
  y: number;
  /** Extent along board length axis, mm. */
  w: number;
  /** Extent along board width axis, mm. */
  h: number;
  areaMm2: number;
}

export interface BoardLayout {
  board: BoardSpec;
  index: number;
  /**
   * Stable sheet id for this run (`A1`…), matching Plus persist `boardCode`.
   * Optional on fixtures; `nestPanels` / guillotine always stamp it.
   */
  boardId?: string;
  placed: PlacedRect[];
  /** Used area / board area, 0..1. */
  utilization: number;
  /** Largest leftover rectangles on this sheet (shop-floor scrap hints). */
  remnants: RemnantHint[];
}

/** Roll-up metrics across all nested sheets. */
export interface NestingSummary {
  sheetCount: number;
  /** Σ(placed rect areas) / Σ(sheet areas). */
  overallUtilization: number;
  totalBoardAreaMm2: number;
  totalPlacedAreaMm2: number;
  placedRectCount: number;
  unplacedPanelCount: number;
}

export interface NestingResult {
  boards: BoardLayout[];
  unplaced: NestPanel[];
  summary: NestingSummary;
}

interface FreeRect { x: number; y: number; w: number; h: number; }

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

function findBestPlacement(panel: NestPanel, free: FreeRect[], allowRotate: boolean) {
  let best: { idx: number; x: number; y: number; w: number; h: number; score: number; rotated: boolean } | null = null;
  for (let i = 0; i < free.length; i++) {
    const fr = free[i];
    if (!fr) continue;
    // Try without rotation
    if (panel.length <= fr.w && panel.width <= fr.h) {
      const score = Math.min(fr.w - panel.length, fr.h - panel.width);
      if (!best || score < best.score) {
        best = { idx: i, x: fr.x, y: fr.y, w: panel.length, h: panel.width, score, rotated: false };
      }
    }
    // Try rotated
    if (allowRotate && panel.width <= fr.w && panel.length <= fr.h) {
      const score = Math.min(fr.w - panel.width, fr.h - panel.length);
      if (!best || score < best.score) {
        best = { idx: i, x: fr.x, y: fr.y, w: panel.width, h: panel.length, score, rotated: true };
      }
    }
  }
  return best;
}

function splitFreeRect(fr: FreeRect, used: { x: number; y: number; w: number; h: number }): FreeRect[] {
  const out: FreeRect[] = [];
  if (used.x >= fr.x + fr.w || used.x + used.w <= fr.x || used.y >= fr.y + fr.h || used.y + used.h <= fr.y) {
    return [fr];
  }
  if (used.x > fr.x) out.push({ x: fr.x, y: fr.y, w: used.x - fr.x, h: fr.h });
  if (used.x + used.w < fr.x + fr.w) out.push({ x: used.x + used.w, y: fr.y, w: fr.x + fr.w - (used.x + used.w), h: fr.h });
  if (used.y > fr.y) out.push({ x: fr.x, y: fr.y, w: fr.w, h: used.y - fr.y });
  if (used.y + used.h < fr.y + fr.h) out.push({ x: fr.x, y: used.y + used.h, w: fr.w, h: fr.y + fr.h - (used.y + used.h) });
  return out;
}

function pruneFreeRects(rects: FreeRect[]): FreeRect[] {
  return rects.filter((a, i) =>
    !rects.some((b, j) =>
      i !== j && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
    )
  );
}

function significantRemnants(free: FreeRect[], boardAreaMm2: number): RemnantHint[] {
  const minA = Math.max(50_000, boardAreaMm2 * 0.015);
  return free
    .map((fr) => ({ ...fr, areaMm2: fr.w * fr.h }))
    .filter((r) => r.areaMm2 >= minA)
    .sort((a, b) => b.areaMm2 - a.areaMm2)
    .slice(0, 8)
    .map(({ x, y, w, h, areaMm2 }) => ({ x, y, w, h, areaMm2 }));
}

function packBoard(
  board: BoardSpec,
  panels: NestPanel[]
): { placed: PlacedRect[]; remaining: NestPanel[]; freeRects: FreeRect[] } {
  const kerf = board.kerf ?? 4;
  const free: FreeRect[] = [{ x: 0, y: 0, w: board.length, h: board.width }];
  const placed: PlacedRect[] = [];
  const remaining: NestPanel[] = [];

  // Sort largest area first - common nesting heuristic.
  const queue = [...panels].sort((a, b) => b.width * b.length - a.width * a.length);

  for (const p of queue) {
    const allowRotate = p.grain === 'none' || !p.grain;
    const choice = findBestPlacement(p, free, allowRotate);
    if (!choice) {
      remaining.push(p);
      continue;
    }
    placed.push({ panelId: p.id, panel: p.panel, x: choice.x, y: choice.y, w: choice.w, h: choice.h, rotated: choice.rotated });
    const consumed = { x: choice.x, y: choice.y, w: choice.w + kerf, h: choice.h + kerf };
    const next: FreeRect[] = [];
    for (const fr of free) next.push(...splitFreeRect(fr, consumed));
    free.splice(0, free.length, ...pruneFreeRects(next));
  }
  return { placed, remaining, freeRects: pruneFreeRects(free) };
}

function buildSummary(boards: BoardLayout[], unplaced: NestPanel[]): NestingSummary {
  let totalBoardAreaMm2 = 0;
  let totalPlacedAreaMm2 = 0;
  let placedRectCount = 0;
  for (const b of boards) {
    const a = b.board.width * b.board.length;
    totalBoardAreaMm2 += a;
    for (const r of b.placed) {
      totalPlacedAreaMm2 += r.w * r.h;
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

/** Algorithm identifier persisted on layout runs (`CutlistLayoutRun.algorithm`). */
export const NESTING_ALGORITHM_ID = 'maxrects-bssf@1';

export function nestPanels(rows: CutlistRow[], boards: BoardSpec[]): NestingResult {
  const result: BoardLayout[] = [];
  const unplaced: NestPanel[] = [];
  // Group by material+thickness
  const grouped = new Map<string, NestPanel[]>();
  for (const p of expandCopies(rows)) {
    const k = `${p.material}|${p.thick}`;
    const arr = grouped.get(k) ?? [];
    arr.push(p);
    grouped.set(k, arr);
  }
  for (const [key, panels] of grouped) {
    const [material, thickStr] = key.split('|');
    const thick = Number(thickStr);
    const board = boards.find((b) => b.material === material && b.thick === thick);
    if (!board) {
      unplaced.push(...panels);
      continue;
    }
    let queue = panels;
    let index = 0;
    while (queue.length > 0) {
      const { placed, remaining, freeRects } = packBoard(board, queue);
      if (placed.length === 0) {
        unplaced.push(...remaining);
        break;
      }
      const usedArea = placed.reduce((s, r) => s + r.w * r.h, 0);
      const boardArea = board.width * board.length;
      const remnants = significantRemnants(freeRects, boardArea);
      result.push({ board, index, placed, utilization: usedArea / boardArea, remnants });
      queue = remaining;
      index += 1;
    }
  }
  const stamped = stampNestBoardIds(result);
  return { boards: stamped, unplaced, summary: buildSummary(stamped, unplaced) };
}
