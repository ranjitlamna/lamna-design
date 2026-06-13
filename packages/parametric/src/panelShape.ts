import type { CutlistRow } from '@lamna/types';

/** Closed 2D outline in panel-local mm (origin bottom-left of bbox). */
export type ContourOutlineMm = [number, number][];

export type PanelShapeRect = {
  kind: 'rect';
  /** Inner cut-outs (jaali / fretwork) in panel-local mm. */
  holesMm?: ContourOutlineMm[];
};
export type PanelShapeContour = {
  kind: 'contour';
  outlineMm: ContourOutlineMm;
  /** Inner cut-outs (jaali / fretwork) in the same panel-local space as `outlineMm`. */
  holesMm?: ContourOutlineMm[];
};
export type PanelShape = PanelShapeRect | PanelShapeContour;

export type ShapedCutlistRow = CutlistRow & {
  shape?: PanelShape;
  /** True-shape nesting hint (extends trueshape-simple@1). */
  footprint?: 'rect' | 'l-cut' | 'contour';
  /** Convex / sampled contour vertices for nesting when footprint=contour. */
  contourVertices?: ContourOutlineMm;
};

/** Shoelace formula — absolute area in mm². */
export function polygonAreaMm2(vertices: ContourOutlineMm): number {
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

/** Perimeter length in mm. */
export function polygonPerimeterMm(vertices: ContourOutlineMm): number {
  let p = 0;
  const n = vertices.length;
  if (n < 2) return 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = vertices[i]!;
    const [x2, y2] = vertices[(i + 1) % n]!;
    const dx = x2 - x1;
    const dy = y2 - y1;
    p += Math.hypot(dx, dy);
  }
  return p;
}

export function bboxForOutline(outline: ContourOutlineMm): { width: number; length: number } {
  if (!outline.length) return { width: 0, length: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { width: Math.max(0, maxX - minX), length: Math.max(0, maxY - minY) };
}

/** Normalize outline so min corner is (0,0) within bbox. */
export function normalizeOutline(outline: ContourOutlineMm): ContourOutlineMm {
  const { width, length } = bboxForOutline(outline);
  if (!outline.length) return [];
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }
  return outline.map(([x, y]) => [x - minX, y - minY] as [number, number]);
}

/** Sum of hole areas on a shape (0 when none). */
export function shapeHolesAreaMm2(shape: PanelShape | undefined): number {
  if (!shape?.holesMm?.length) return 0;
  let a = 0;
  for (const hole of shape.holesMm) a += polygonAreaMm2(hole);
  return a;
}

/** Sum of hole cut perimeters on a shape, mm (0 when none). */
export function shapeHolesPerimeterMm(shape: PanelShape | undefined): number {
  if (!shape?.holesMm?.length) return 0;
  let p = 0;
  for (const hole of shape.holesMm) p += polygonPerimeterMm(hole);
  return p;
}

export function rowTrueAreaMm2(row: ShapedCutlistRow): number {
  const holes = shapeHolesAreaMm2(row.shape);
  if (row.shape?.kind === 'contour') {
    return Math.max(0, polygonAreaMm2(row.shape.outlineMm) - holes) * row.copies;
  }
  if (row.contourVertices?.length) {
    return Math.max(0, polygonAreaMm2(row.contourVertices) - holes) * row.copies;
  }
  return Math.max(0, row.width * row.length - holes) * row.copies;
}

export function rowContourLengthM(row: ShapedCutlistRow): number {
  // Holes add real machining length: every inner contour must be routed.
  const holesMm = shapeHolesPerimeterMm(row.shape);
  if (row.shape?.kind === 'contour') {
    return ((polygonPerimeterMm(row.shape.outlineMm) + holesMm) * row.copies) / 1000;
  }
  if (row.contourVertices?.length) {
    return ((polygonPerimeterMm(row.contourVertices) + holesMm) * row.copies) / 1000;
  }
  return ((2 * (row.width + row.length) + holesMm) * row.copies) / 1000;
}

/** Build a contoured cutlist row from a closed outline (mm), with optional
 *  inner holes (jaali / fretwork). Holes are shifted into the same
 *  normalized space as the outline. */
export function contouredCutlistRow(
  panel: string,
  outline: ContourOutlineMm,
  thick: number,
  material: string,
  copies = 1,
  holes?: ContourOutlineMm[]
): ShapedCutlistRow {
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
  }
  const shift = (pts: ContourOutlineMm): ContourOutlineMm =>
    pts.map(([x, y]) => [x - minX, y - minY] as [number, number]);
  const norm = shift(outline);
  const normHoles = holes?.length ? holes.map(shift) : undefined;
  const { width, length } = bboxForOutline(norm);
  return {
    panel,
    copies,
    thick,
    width: Math.round(width),
    length: Math.round(length),
    material,
    f: '',
    b: '',
    l: '',
    r: '',
    info: '',
    shape: { kind: 'contour', outlineMm: norm, ...(normHoles ? { holesMm: normHoles } : {}) },
    footprint: 'contour',
    contourVertices: norm,
  };
}
