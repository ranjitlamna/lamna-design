import type { CutlistRow } from './types.js';
import { buildTrueShapeBoardCutHints } from './trueShapeCutHints.js';
import { decodeOptimizerRowInfo } from './optimizerRowMeta.js';
import {
  nestPanels,
  NESTING_ALGORITHM_ID as RECT_ALGORITHM_ID,
  type BoardSpec,
  type NestingResult,
  type NestPanel,
} from './nesting.js';

/** Convex polygon footprint in mm, origin at bottom-left of bounding box. */
export type NestFootprint = {
  /** Axis-aligned bounding box width (mm). Must match row.width when set. */
  bboxW: number;
  /** Axis-aligned bounding box height (mm). Must match row.length when set. */
  bboxH: number;
  /** Convex polygon vertices [x,y] clockwise, within [0,bboxW]×[0,bboxH]. */
  vertices: [number, number][];
};

export const TRUESHAPE_ALGORITHM_ID = 'trueshape-simple@1';

/** Shoelace formula — absolute area in mm². */
export function polygonAreaMm2(vertices: [number, number][]): number {
  let a = 0;
  const n = vertices.length;
  if (n < 3) return 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = vertices[i]!;
    const [x2, y2] = vertices[(i + 1) % n]!;
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

/**
 * L-cut (convex hexagon) from a rectangular panel with one corner notch.
 * `notchW`/`notchH` are cut from the named corner inside the bbox.
 */
export function lCutFootprint(
  width: number,
  length: number,
  notchW: number,
  notchH: number,
  corner: 'bl' | 'br' | 'tl' | 'tr' = 'bl'
): NestFootprint {
  const nw = Math.min(Math.max(0, notchW), width);
  const nh = Math.min(Math.max(0, notchH), length);
  let vertices: [number, number][];
  switch (corner) {
    case 'bl':
      vertices = [
        [nw, 0],
        [width, 0],
        [width, length],
        [0, length],
        [0, nh],
        [nw, nh],
      ];
      break;
    case 'br':
      vertices = [
        [0, 0],
        [width - nw, 0],
        [width - nw, nh],
        [width, nh],
        [width, length],
        [0, length],
      ];
      break;
    case 'tl':
      vertices = [
        [0, 0],
        [width, 0],
        [width, length],
        [nw, length],
        [nw, length - nh],
        [0, length - nh],
      ];
      break;
    case 'tr':
      vertices = [
        [0, 0],
        [width, 0],
        [width, length - nh],
        [width - nw, length - nh],
        [width - nw, length],
        [0, length],
      ];
      break;
    default:
      vertices = [
        [0, 0],
        [width, 0],
        [width, length],
        [0, length],
      ];
  }
  return { bboxW: width, bboxH: length, vertices };
}

export interface TrueShapeCutlistRow extends CutlistRow {
  /** When `l-cut`, uses `notchW`/`notchH`/`notchCorner` for true area. */
  footprint?: 'rect' | 'l-cut' | 'contour';
  notchW?: number;
  notchH?: number;
  notchCorner?: 'bl' | 'br' | 'tl' | 'tr';
  /** Sampled closed contour in panel-local mm (footprint `contour`). */
  contourVertices?: [number, number][];
  shape?: { kind: 'rect' } | { kind: 'contour'; outlineMm: [number, number][] };
}

function contourVerticesForRow(row: TrueShapeCutlistRow): [number, number][] | null {
  if (row.contourVertices?.length) return row.contourVertices;
  if (row.shape?.kind === 'contour') return row.shape.outlineMm;
  return null;
}

const CORNER_ROT90: Record<'bl' | 'br' | 'tl' | 'tr', 'bl' | 'br' | 'tl' | 'tr'> = {
  bl: 'tl',
  tl: 'tr',
  tr: 'br',
  br: 'bl',
};

function bboxScore(w: number, h: number): number {
  return w * h * 1000 + w;
}

/** Rotate contour 90° CW; returns new row with swapped bbox dims. */
export function optimizeContourOrientation(row: TrueShapeCutlistRow): TrueShapeCutlistRow {
  const verts = contourVerticesForRow(row);
  if (!verts || verts.length < 3) return row;
  const rotated: [number, number][] = verts.map(([x, y]) => [y, -x]);
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of rotated) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }
  const norm = rotated.map(([x, y]) => [x - minX, y - minY] as [number, number]);
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of norm) {
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const area0 = row.width * row.length;
  const area90 = maxX * maxY;
  if (area90 >= area0) return row;
  return {
    ...row,
    width: Math.round(maxX),
    length: Math.round(maxY),
    contourVertices: norm,
    shape: row.shape?.kind === 'contour' ? { kind: 'contour', outlineMm: norm } : row.shape,
    footprint: 'contour',
  };
}

/** Prefer shorter bbox width for plain rectangles (90° rotation when it helps packers). */
export function optimizeRectOrientation(row: TrueShapeCutlistRow): TrueShapeCutlistRow {
  if (row.width <= row.length) return row;
  return { ...row, width: row.length, length: row.width };
}

/** Try 0° vs 90° for L-cut footprints; pick tighter bbox. */
export function optimizeLCutOrientation(row: TrueShapeCutlistRow): TrueShapeCutlistRow {
  const nw = row.notchW ?? 0;
  const nh = row.notchH ?? 0;
  const corner = row.notchCorner ?? 'bl';
  const fp0 = lCutFootprint(row.width, row.length, nw, nh, corner);
  const fp90 = lCutFootprint(
    row.length,
    row.width,
    nh,
    nw,
    CORNER_ROT90[corner]
  );
  const score0 = bboxScore(fp0.bboxW, fp0.bboxH);
  const score90 = bboxScore(fp90.bboxW, fp90.bboxH);
  if (score90 >= score0) return row;
  return {
    ...row,
    width: fp90.bboxW,
    length: fp90.bboxH,
    notchW: nh,
    notchH: nw,
    notchCorner: CORNER_ROT90[corner],
  };
}

const L_CUT_RE =
  /(?:l-cut|l\s+cut|lc)\s*[: ]?\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)(?:\s+(bl|br|tl|tr))?/i;

/** Infer L-cut footprint from row info / description (PROD-1234). */
export function inferLCutFromRow(row: CutlistRow): TrueShapeCutlistRow {
  const base = row as TrueShapeCutlistRow;
  if (base.footprint === 'l-cut' && base.notchW != null && base.notchH != null) return base;
  const decoded = decodeOptimizerRowInfo(row.info);
  const text = `${decoded.info || ''} ${decoded.description || ''} ${row.info || ''}`.trim();
  const m = text.match(L_CUT_RE);
  if (!m) return base;
  const corner = (m[3]?.toLowerCase() as 'bl' | 'br' | 'tl' | 'tr' | undefined) ?? 'bl';
  return {
    ...base,
    footprint: 'l-cut',
    notchW: Number(m[1]),
    notchH: Number(m[2]),
    notchCorner: corner,
  };
}

/** Best 0°/90° orientation for rect, L-cut, or contour rows before nesting. */
export function optimizePanelOrientation(row: TrueShapeCutlistRow): TrueShapeCutlistRow {
  if (row.footprint === 'contour' || row.shape?.kind === 'contour') {
    return optimizeContourOrientation(row);
  }
  if (row.footprint === 'l-cut' && row.notchW != null && row.notchH != null) {
    return optimizeLCutOrientation(row);
  }
  return optimizeRectOrientation(row);
}

function trueAreaForRow(row: TrueShapeCutlistRow): number {
  const contour = contourVerticesForRow(row);
  if (row.footprint === 'contour' && contour?.length) {
    return polygonAreaMm2(contour);
  }
  if (row.footprint === 'l-cut' && row.notchW != null && row.notchH != null) {
    const fp = lCutFootprint(
      row.width,
      row.length,
      row.notchW,
      row.notchH,
      row.notchCorner ?? 'bl'
    );
    return polygonAreaMm2(fp.vertices);
  }
  return row.width * row.length;
}

export function enrichTrueShapeRows(rows: CutlistRow[]): TrueShapeCutlistRow[] {
  return rows.map((r) => optimizePanelOrientation(inferLCutFromRow(r)));
}

/**
 * True-shape nesting v1: placement uses axis-aligned bounding boxes (same
 * MAXRECTS packer as rect nesting) but utilization metrics use polygon area.
 */
export function nestPanelsTrueShape(
  rows: TrueShapeCutlistRow[],
  boards: BoardSpec[],
  cutHintOpts?: import('./trueShapeCutHints.js').TrueShapeCutHintOptions,
): NestingResult & {
  algorithm: string;
  trueAreaMm2: number;
  bboxAreaMm2: number;
  boardCutHints: import('./trueShapeCutHints.js').TrueShapeBoardCutHints[];
} {
  const oriented = enrichTrueShapeRows(rows);
  const result = nestPanels(oriented, boards);
  let trueAreaMm2 = 0;
  let bboxAreaMm2 = 0;
  const rowByPanel = new Map<string, TrueShapeCutlistRow>();
  for (const r of oriented) rowByPanel.set(r.panel, r);

  for (const board of result.boards) {
    for (const p of board.placed) {
      const src = rowByPanel.get(p.panel);
      if (src) {
        trueAreaMm2 += trueAreaForRow(src);
        bboxAreaMm2 += p.w * p.h;
      } else {
        trueAreaMm2 += p.w * p.h;
        bboxAreaMm2 += p.w * p.h;
      }
    }
  }

  const boardCutHints = result.boards.map((b) =>
    buildTrueShapeBoardCutHints(b.placed, { width: b.board.width, length: b.board.length }, cutHintOpts),
  );

  const boardArea = result.summary.totalBoardAreaMm2;
  const trueUtil = boardArea > 0 ? trueAreaMm2 / boardArea : 0;

  return {
    ...result,
    algorithm: TRUESHAPE_ALGORITHM_ID,
    trueAreaMm2,
    bboxAreaMm2,
    boardCutHints,
    summary: {
      ...result.summary,
      overallUtilization: trueUtil,
      totalPlacedAreaMm2: trueAreaMm2,
    },
  };
}

export { RECT_ALGORITHM_ID };
