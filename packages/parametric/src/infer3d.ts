import type { Vec3Mm } from './draftOps.js';

/**
 * 3D inference engine — pure, side-effect-free, deterministic. The 3D analogue
 * of `snap.ts`. Given the cursor's free world point (mm), a set of candidate
 * geometry primitives (vertices, edges, face centres), a world-mm tolerance,
 * and an optional anchor (the last placed point), it returns the best inferred
 * point plus which inference kind won and the references that generated it.
 *
 * SketchUp-style cues the viewport paints from `result.kind`:
 *  - endpoint / midpoint / face-center / on-edge → coloured marker at `point`
 *  - axis-x / axis-y / axis-z → coloured guide along the world axis
 *  - parallel → guide parallel to a reference edge
 *
 * The engine holds no state — call `infer3d()` per pointer-move and memoise.
 */

export type Infer3dKind =
  | 'free'
  | 'endpoint'
  | 'midpoint'
  | 'on-edge'
  | 'face-center'
  | 'axis-x'
  | 'axis-y'
  | 'axis-z'
  | 'parallel'
  | 'perpendicular'
  | 'intersection';

export interface Infer3dPoint {
  p: Vec3Mm;
  /** Reference id (moduleId / wallId / vertex tag). */
  ref?: string;
  /** Distinguishes vertices from face centres so the engine can prioritise. */
  role?: 'vertex' | 'face-center';
}

export interface Infer3dSegment {
  a: Vec3Mm;
  b: Vec3Mm;
  ref?: string;
}

export interface Infer3dInputs {
  /** Explicit snap points: box corners, wall endpoints, face centres, … */
  points: Infer3dPoint[];
  /** Edges for midpoint / on-edge / parallel inference. */
  segments: Infer3dSegment[];
}

export interface Infer3dResult {
  point: Vec3Mm;
  kind: Infer3dKind;
  refs: string[];
  /** Optional guide line endpoints (world mm) the viewport can draw. */
  guide?: { a: Vec3Mm; b: Vec3Mm };
  /** Second guide (intersection cross-arm). */
  guide2?: { a: Vec3Mm; b: Vec3Mm };
}

export interface Infer3dOptions {
  /** World-space pull radius (mm). Caller converts px → mm via camera. */
  tolMm: number;
  /** Anchor point (last placed). Enables axis + parallel locks. */
  from?: Vec3Mm;
  /** Length of axis guide lines drawn from the anchor (mm). Default 1000. */
  axisGuideMm?: number;
  enabled?: Partial<Record<Infer3dKind, boolean>>;
}

const ALL_ON: Record<Infer3dKind, boolean> = {
  free: true,
  endpoint: true,
  midpoint: true,
  'on-edge': true,
  'face-center': true,
  'axis-x': true,
  'axis-y': true,
  'axis-z': true,
  parallel: true,
  perpendicular: true,
  intersection: true,
};

const AXES: Array<{ kind: 'axis-x' | 'axis-y' | 'axis-z'; dir: Vec3Mm }> = [
  { kind: 'axis-x', dir: { x: 1, y: 0, z: 0 } },
  { kind: 'axis-y', dir: { x: 0, y: 1, z: 0 } },
  { kind: 'axis-z', dir: { x: 0, y: 0, z: 1 } },
];

/** Best inference for `cursor`, or a free point when nothing is in range. */
export function infer3d(cursor: Vec3Mm, ctx: Infer3dInputs, opts: Infer3dOptions): Infer3dResult {
  const enabled = { ...ALL_ON, ...(opts.enabled ?? {}) };
  const tol = opts.tolMm;
  const candidates: Infer3dResult[] = [];

  for (const pt of ctx.points) {
    const isFace = pt.role === 'face-center';
    const kind: Infer3dKind = isFace ? 'face-center' : 'endpoint';
    if (!enabled[kind]) continue;
    if (dist3(pt.p, cursor) <= tol) {
      candidates.push({ point: { ...pt.p }, kind, refs: pt.ref ? [pt.ref] : [] });
    }
  }

  for (const seg of ctx.segments) {
    if (enabled.midpoint) {
      const m = mid(seg.a, seg.b);
      if (dist3(m, cursor) <= tol) {
        candidates.push({ point: m, kind: 'midpoint', refs: seg.ref ? [seg.ref] : [] });
      }
    }
    if (enabled['on-edge']) {
      const foot = projectOntoSegment(cursor, seg.a, seg.b);
      if (dist3(foot, cursor) <= tol) {
        candidates.push({ point: foot, kind: 'on-edge', refs: seg.ref ? [seg.ref] : [] });
      }
    }
  }

  if (opts.from) {
    const guideLen = opts.axisGuideMm ?? 1000;
    for (const ax of AXES) {
      if (!enabled[ax.kind]) continue;
      const foot = projectOntoLine(cursor, opts.from, ax.dir);
      if (dist3(foot, cursor) <= tol) {
        candidates.push({
          point: foot,
          kind: ax.kind,
          refs: [],
          guide: { a: sub(foot, scale(ax.dir, guideLen)), b: add(foot, scale(ax.dir, guideLen)) },
        });
      }
    }
    if (enabled.parallel) {
      const r = parallelCandidate(cursor, opts.from, ctx, tol);
      if (r) candidates.push(r);
    }
    if (enabled.perpendicular) {
      const r = perpendicularCandidate(cursor, opts.from, ctx, tol);
      if (r) candidates.push(r);
    }
  }

  if (enabled.intersection) {
    const r = intersectionCandidate(cursor, ctx, tol);
    if (r) candidates.push(r);
  }

  // Highest-priority kind in range, then nearest within that kind.
  const priority: Infer3dKind[] = [
    'endpoint',
    'intersection',
    'midpoint',
    'face-center',
    'axis-x',
    'axis-y',
    'axis-z',
    'parallel',
    'perpendicular',
    'on-edge',
    'free',
  ];
  for (const kind of priority) {
    const within = candidates.filter((c) => c.kind === kind);
    if (within.length === 0) continue;
    within.sort((a, b) => dist3(a.point, cursor) - dist3(b.point, cursor));
    const top = within[0];
    if (top) return top;
  }

  return { point: { ...cursor }, kind: 'free', refs: [] };
}

/**
 * Snap push/pull drag distance along a face normal using the same inference
 * kinds as sketch tools (endpoint, midpoint, intersection, …).
 */
export function inferPushPullDistance(
  cursorMm: Vec3Mm,
  axisOriginMm: Vec3Mm,
  axisDir: Vec3Mm,
  ctx: Infer3dInputs,
  opts: Infer3dOptions
): { distanceMm: number; inference: Infer3dResult } {
  const axis = normalize(axisDir);
  const rawDist = dot(sub(cursorMm, axisOriginMm), axis);
  const inf = infer3d(cursorMm, ctx, opts);
  if (inf.kind === 'free') {
    return { distanceMm: rawDist, inference: inf };
  }
  const snapDist = dot(sub(inf.point, axisOriginMm), axis);
  return { distanceMm: snapDist, inference: inf };
}

function parallelCandidate(
  cursor: Vec3Mm,
  from: Vec3Mm,
  ctx: Infer3dInputs,
  tol: number
): Infer3dResult | null {
  let best: Infer3dResult | null = null;
  let bestErr = Infinity;
  for (const seg of ctx.segments) {
    const d = sub(seg.b, seg.a);
    const len = mag(d);
    if (len < 1e-9) continue;
    const dir = scale(d, 1 / len);
    const proj = projectOntoLine(cursor, from, dir);
    const err = dist3(proj, cursor);
    if (err < tol && err < bestErr) {
      bestErr = err;
      best = {
        point: proj,
        kind: 'parallel',
        refs: seg.ref ? [seg.ref] : [],
        guide: { a: { ...from }, b: proj },
      };
    }
  }
  return best;
}

function perpendicularCandidate(
  cursor: Vec3Mm,
  from: Vec3Mm,
  ctx: Infer3dInputs,
  tol: number
): Infer3dResult | null {
  let best: Infer3dResult | null = null;
  let bestErr = Infinity;
  for (const seg of ctx.segments) {
    const d = sub(seg.b, seg.a);
    const len = mag(d);
    if (len < 1e-9) continue;
    const dir = scale(d, 1 / len);
    const foot = projectOntoLine(from, seg.a, seg.b);
    const along = sub(from, foot);
    const alen = mag(along);
    if (alen < 1e-9) continue;
    const perpDir = scale(along, 1 / alen);
    const proj = projectOntoLine(cursor, from, perpDir);
    const err = dist3(proj, cursor);
    if (err < tol && err < bestErr) {
      bestErr = err;
      best = {
        point: proj,
        kind: 'perpendicular',
        refs: seg.ref ? [seg.ref] : [],
        guide: { a: { ...from }, b: proj },
      };
    }
  }
  return best;
}

function intersectionCandidate(
  cursor: Vec3Mm,
  ctx: Infer3dInputs,
  tol: number
): Infer3dResult | null {
  const segs = ctx.segments;
  let best: Infer3dResult | null = null;
  let bestErr = Infinity;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const hit = segmentSegmentClosest(segs[i]!, segs[j]!);
      if (!hit) continue;
      const err = dist3(hit, cursor);
      if (err < tol && err < bestErr) {
        bestErr = err;
        const refs = [segs[i]!.ref, segs[j]!.ref].filter(Boolean) as string[];
        const arm = 120;
        const d1 = normalize(sub(segs[i]!.b, segs[i]!.a));
        const d2 = normalize(sub(segs[j]!.b, segs[j]!.a));
        best = {
          point: hit,
          kind: 'intersection',
          refs,
          guide: { a: sub(hit, scale(d1, arm)), b: add(hit, scale(d1, arm)) },
          guide2: { a: sub(hit, scale(d2, arm)), b: add(hit, scale(d2, arm)) },
        };
      }
    }
  }
  return best;
}

/** Closest point between two segments; returns midpoint of closest approach when near-crossing. */
function segmentSegmentClosest(a: Infer3dSegment, b: Infer3dSegment): Vec3Mm | null {
  const d1 = sub(a.b, a.a);
  const d2 = sub(b.b, b.a);
  const r = sub(a.a, b.a);
  const a1 = dot(d1, d1);
  const a2 = dot(d2, d2);
  const a3 = dot(d2, d1);
  const b1 = dot(d1, r);
  const b2 = dot(d2, r);
  const denom = a1 * a2 - a3 * a3;
  if (Math.abs(denom) < 1e-12) return null;
  let t = (a3 * b2 - a2 * b1) / denom;
  let u = (a1 * b2 - a3 * b1) / denom;
  t = Math.max(0, Math.min(1, t));
  u = Math.max(0, Math.min(1, u));
  const p1 = add(a.a, scale(d1, t));
  const p2 = add(b.a, scale(d2, u));
  if (dist3(p1, p2) > tolLineGap()) return null;
  return mid(p1, p2);
}

function tolLineGap(): number {
  return 5; // mm — treat skew lines within 5 mm as intersecting for cues
}

// -- vector helpers ----------------------------------------------------------

function sub(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function add(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function scale(a: Vec3Mm, s: number): Vec3Mm {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
function dot(a: Vec3Mm, b: Vec3Mm): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function mag(a: Vec3Mm): number {
  return Math.hypot(a.x, a.y, a.z);
}
function normalize(a: Vec3Mm): Vec3Mm {
  const m = mag(a);
  if (m < 1e-12) return { x: 0, y: 0, z: 1 };
  return scale(a, 1 / m);
}
function dist3(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function mid(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

/** Nearest point on the infinite line through `origin` with unit-ish `dir`. */
function projectOntoLine(p: Vec3Mm, origin: Vec3Mm, dir: Vec3Mm): Vec3Mm {
  const len2 = dot(dir, dir);
  if (len2 < 1e-18) return { ...origin };
  const t = dot(sub(p, origin), dir) / len2;
  return add(origin, scale(dir, t));
}

/** Nearest point on the finite segment a→b (clamped to endpoints). */
function projectOntoSegment(p: Vec3Mm, a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  if (len2 < 1e-18) return { ...a };
  let t = dot(sub(p, a), ab) / len2;
  t = Math.max(0, Math.min(1, t));
  return add(a, scale(ab, t));
}
