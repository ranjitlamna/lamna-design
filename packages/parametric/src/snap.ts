import type { Module, Point2D, Wall } from '@lamna/types';

/**
 * Snap engine — pure, side-effect-free, deterministic.
 *
 * Inputs:
 *  - the user's free cursor position (world mm),
 *  - the active room's walls / modules,
 *  - the camera scale (so screen-space tolerances behave consistently),
 *  - feature flags (which snap kinds are enabled).
 *
 * Output: the snapped point + which snap kind won + the references that
 * generated it. The plan canvas paints the appropriate guide based on
 * `result.kind`.
 *
 * The engine deliberately does **not** hold state — call `snap()` per
 * pointer-move and let React/Konva memoise.
 */

export type SnapKind =
  | 'free'
  | 'grid'
  | 'endpoint'
  | 'midpoint'
  | 'perpendicular'
  | 'parallel'
  | 'intersection'
  | 'angle'
  | 'extension';

export interface SnapResult {
  point: Point2D;
  kind: SnapKind;
  /** Snap target reference ids (wallId/moduleId), if any. */
  refs: string[];
  /** Optional guide line endpoints in world space. */
  guide?: { a: Point2D; b: Point2D };
}

export interface SnapOptions {
  /** Grid step (mm). Set to 0 to disable grid snap. */
  gridMm: number;
  /** Pixel-space pull radius. Converted to world mm via `worldPerPx`. */
  pullPx: number;
  /** Camera scale (px / mm). 1 mm = `scale` px. */
  scale: number;
  /** Optional anchor point — when present, perpendicular/parallel/angle locks
   *  use the segment from `from` to the cursor. */
  from?: Point2D;
  /** Angle-lock step (deg). Common values: 90, 45, 15. 0 = disabled. */
  angleLockDeg?: number;
  enabled?: Partial<Record<SnapKind, boolean>>;
}

interface SnapInputs {
  walls: Wall[];
  modules: Module[];
}

const ALL_ON: Record<SnapKind, boolean> = {
  free: true,
  grid: true,
  endpoint: true,
  midpoint: true,
  perpendicular: true,
  parallel: true,
  intersection: true,
  angle: true,
  extension: true,
};

/** Main entry: returns the best snap candidate for the cursor. */
export function snap(cursor: Point2D, ctx: SnapInputs, opts: SnapOptions): SnapResult {
  const enabled = { ...ALL_ON, ...(opts.enabled ?? {}) };
  const tolMm = opts.scale > 0 ? opts.pullPx / opts.scale : opts.pullPx;
  const candidates: SnapResult[] = [];

  if (enabled.endpoint) candidates.push(...endpointCandidates(cursor, ctx, tolMm));
  if (enabled.midpoint) candidates.push(...midpointCandidates(cursor, ctx, tolMm));
  if (enabled.intersection) candidates.push(...intersectionCandidates(cursor, ctx, tolMm));
  if (enabled.perpendicular && opts.from) {
    const r = perpendicularCandidate(cursor, opts.from, ctx, tolMm);
    if (r) candidates.push(r);
  }
  if (enabled.parallel && opts.from) {
    const r = parallelCandidate(cursor, opts.from, ctx, tolMm);
    if (r) candidates.push(r);
  }
  if (enabled.angle && opts.from && opts.angleLockDeg && opts.angleLockDeg > 0) {
    const r = angleLockCandidate(cursor, opts.from, opts.angleLockDeg);
    if (r) candidates.push(r);
  }
  if (enabled.extension) candidates.push(...extensionCandidates(cursor, ctx, tolMm));

  // Prefer the highest-priority kind that is within tolerance, then nearest.
  const priority: SnapKind[] = [
    'endpoint',
    'midpoint',
    'intersection',
    'perpendicular',
    'parallel',
    'angle',
    'extension',
    'grid',
    'free',
  ];
  for (const kind of priority) {
    const matches = candidates.filter((c) => c.kind === kind);
    if (matches.length === 0) continue;
    const within = matches.filter((c) => dist(c.point, cursor) <= tolMm);
    if (within.length === 0) continue;
    within.sort((a, b) => dist(a.point, cursor) - dist(b.point, cursor));
    const top = within[0];
    if (top) return top;
  }

  if (enabled.grid && opts.gridMm > 0) {
    const g = opts.gridMm;
    return {
      point: { x: Math.round(cursor.x / g) * g, y: Math.round(cursor.y / g) * g },
      kind: 'grid',
      refs: [],
    };
  }
  return { point: cursor, kind: 'free', refs: [] };
}

function endpointCandidates(c: Point2D, { walls, modules }: SnapInputs, tol: number): SnapResult[] {
  const out: SnapResult[] = [];
  for (const w of walls) {
    if (dist(w.start, c) <= tol) out.push({ point: { ...w.start }, kind: 'endpoint', refs: [w.id] });
    if (dist(w.end, c) <= tol) out.push({ point: { ...w.end }, kind: 'endpoint', refs: [w.id] });
  }
  for (const m of modules) {
    const corners = [
      { x: m.x, y: m.y },
      { x: m.x + m.width, y: m.y },
      { x: m.x, y: m.y + m.depth },
      { x: m.x + m.width, y: m.y + m.depth },
    ];
    for (const p of corners) {
      if (dist(p, c) <= tol) out.push({ point: p, kind: 'endpoint', refs: [m.id] });
    }
  }
  return out;
}

function midpointCandidates(c: Point2D, { walls }: SnapInputs, tol: number): SnapResult[] {
  const out: SnapResult[] = [];
  for (const w of walls) {
    const m = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    if (dist(m, c) <= tol) out.push({ point: m, kind: 'midpoint', refs: [w.id] });
  }
  return out;
}

function intersectionCandidates(c: Point2D, { walls }: SnapInputs, tol: number): SnapResult[] {
  const out: SnapResult[] = [];
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const wi = walls[i];
      const wj = walls[j];
      if (!wi || !wj) continue;
      const p = segmentIntersection(wi, wj);
      if (p && dist(p, c) <= tol) {
        out.push({ point: p, kind: 'intersection', refs: [wi.id, wj.id] });
      }
    }
  }
  return out;
}

function perpendicularCandidate(
  c: Point2D,
  from: Point2D,
  { walls }: SnapInputs,
  tol: number
): SnapResult | null {
  let best: SnapResult | null = null;
  let bestD = Infinity;
  for (const w of walls) {
    const foot = projectOntoLine(from, w.start, w.end);
    const cursorFoot = projectOntoLine(c, w.start, w.end);
    const d = dist(cursorFoot, c);
    if (d < tol && d < bestD) {
      bestD = d;
      best = {
        point: cursorFoot,
        kind: 'perpendicular',
        refs: [w.id],
        guide: { a: from, b: cursorFoot },
      };
    }
    void foot;
  }
  return best;
}

function parallelCandidate(
  c: Point2D,
  from: Point2D,
  { walls }: SnapInputs,
  tol: number
): SnapResult | null {
  let best: SnapResult | null = null;
  let bestErr = Infinity;
  for (const w of walls) {
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    const ux = dx / len;
    const uy = dy / len;
    const cx = c.x - from.x;
    const cy = c.y - from.y;
    const t = cx * ux + cy * uy;
    const proj = { x: from.x + ux * t, y: from.y + uy * t };
    const err = dist(proj, c);
    if (err < tol && err < bestErr) {
      bestErr = err;
      best = {
        point: proj,
        kind: 'parallel',
        refs: [w.id],
        guide: { a: from, b: proj },
      };
    }
  }
  return best;
}

function angleLockCandidate(c: Point2D, from: Point2D, stepDeg: number): SnapResult | null {
  const dx = c.x - from.x;
  const dy = c.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const angle = Math.atan2(dy, dx);
  const step = (stepDeg * Math.PI) / 180;
  const snapped = Math.round(angle / step) * step;
  const point = { x: from.x + Math.cos(snapped) * len, y: from.y + Math.sin(snapped) * len };
  return { point, kind: 'angle', refs: [], guide: { a: from, b: point } };
}

function extensionCandidates(c: Point2D, { walls }: SnapInputs, tol: number): SnapResult[] {
  const out: SnapResult[] = [];
  for (const w of walls) {
    const proj = projectOntoLine(c, w.start, w.end);
    if (dist(proj, c) <= tol) {
      // On the *extended* line but off-segment.
      const onSeg = pointOnSegment(proj, w);
      if (!onSeg) {
        out.push({
          point: proj,
          kind: 'extension',
          refs: [w.id],
          guide: { a: w.start, b: proj },
        });
      }
    }
  }
  return out;
}

// -- helpers -----------------------------------------------------------------

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function projectOntoLine(p: Point2D, a: Point2D, b: Point2D): Point2D {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { ...a };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

function pointOnSegment(p: Point2D, w: Wall): boolean {
  const t = paramOnLine(p, w.start, w.end);
  return t >= 0 && t <= 1;
}

function paramOnLine(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return 0;
  return ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
}

function segmentIntersection(a: Wall, b: Wall): Point2D | null {
  const x1 = a.start.x;
  const y1 = a.start.y;
  const x2 = a.end.x;
  const y2 = a.end.y;
  const x3 = b.start.x;
  const y3 = b.start.y;
  const x4 = b.end.x;
  const y4 = b.end.y;
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = ((x1 - x3) * (y1 - y2) - (y1 - y3) * (x1 - x2)) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
}
