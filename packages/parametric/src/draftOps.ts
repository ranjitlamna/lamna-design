/**
 * Pure 2D geometry helpers for the CAD draft toolset
 * (line / polyline / trim / offset / fillet). All functions are
 * deterministic and side-effect free so they can be unit-tested in
 * isolation and called from the Konva tools without React state.
 *
 * Coordinates are in millimetres. Polylines are arrays of `Point2D`s
 * (`{ x, y }`). Where a function is "open / closed" aware, the closing
 * edge implied by `closed === true` is treated as a real segment.
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface Segment {
  start: Point2D;
  end: Point2D;
}

const EPS = 1e-6;

// ---------------------------------------------------------------------------
// Vector helpers
// ---------------------------------------------------------------------------

export function sub(a: Point2D, b: Point2D): Point2D {
  return { x: a.x - b.x, y: a.y - b.y };
}
export function add(a: Point2D, b: Point2D): Point2D {
  return { x: a.x + b.x, y: a.y + b.y };
}
export function scale(p: Point2D, k: number): Point2D {
  return { x: p.x * k, y: p.y * k };
}
export function dot(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y;
}
export function cross(a: Point2D, b: Point2D): number {
  return a.x * b.y - a.y * b.x;
}
export function len(p: Point2D): number {
  return Math.hypot(p.x, p.y);
}
export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function normalize(p: Point2D): Point2D {
  const l = len(p);
  return l < EPS ? { x: 0, y: 0 } : { x: p.x / l, y: p.y / l };
}
export function perpLeft(p: Point2D): Point2D {
  // 90° CCW (left-of-direction) rotation. With +Y-down screen space
  // this points to the visual *right*; offset callers control sign.
  return { x: -p.y, y: p.x };
}

// ---------------------------------------------------------------------------
// Offset
// ---------------------------------------------------------------------------

/**
 * Translate a single segment perpendicular to its direction by
 * `distance` mm. Positive distance offsets to the segment's left
 * (CCW normal); negative to the right.
 */
export function offsetSegment(seg: Segment, distance: number): Segment {
  const dir = normalize(sub(seg.end, seg.start));
  const n = scale(perpLeft(dir), distance);
  return { start: add(seg.start, n), end: add(seg.end, n) };
}

/**
 * Offset a polyline by `distance` mm. Implements the simple
 * "miter the offset segments at adjacent intersections" approach.
 * Acceptable for floor-plan drafting, where polylines rarely have
 * tight reflex angles. Falls back to the offset endpoint when two
 * consecutive segments are colinear (i.e. miter is undefined).
 */
export function offsetPolyline(points: Point2D[], distance: number, closed = false): Point2D[] {
  if (points.length < 2) return points.slice();
  const segs: Segment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    segs.push({ start: points[i]!, end: points[i + 1]! });
  }
  if (closed) segs.push({ start: points[points.length - 1]!, end: points[0]! });
  const offsets = segs.map((s) => offsetSegment(s, distance));

  const result: Point2D[] = [];
  if (!closed) result.push(offsets[0]!.start);
  const wrap = closed ? offsets.length : offsets.length - 1;
  for (let i = 0; i < wrap; i += 1) {
    const a = offsets[i]!;
    const b = offsets[(i + 1) % offsets.length]!;
    const inter = lineLineIntersection(a, b);
    result.push(inter ?? a.end);
  }
  if (!closed) result.push(offsets[offsets.length - 1]!.end);
  if (closed) result.push(result[0]!); // close ring
  return result;
}

// ---------------------------------------------------------------------------
// Intersection
// ---------------------------------------------------------------------------

/**
 * Extended line/line intersection (treats segments as infinite lines).
 * Returns the intersection point or `null` for parallel lines.
 */
export function lineLineIntersection(a: Segment, b: Segment): Point2D | null {
  const r = sub(a.end, a.start);
  const s = sub(b.end, b.start);
  const denom = cross(r, s);
  if (Math.abs(denom) < EPS) return null;
  const t = cross(sub(b.start, a.start), s) / denom;
  return { x: a.start.x + r.x * t, y: a.start.y + r.y * t };
}

/**
 * Strict segment/segment intersection. Returns `null` if the
 * intersection lies outside either segment's parameter range.
 */
export function segmentSegmentIntersection(a: Segment, b: Segment): Point2D | null {
  const r = sub(a.end, a.start);
  const s = sub(b.end, b.start);
  const denom = cross(r, s);
  if (Math.abs(denom) < EPS) return null;
  const t = cross(sub(b.start, a.start), s) / denom;
  const u = cross(sub(b.start, a.start), r) / denom;
  if (t < -EPS || t > 1 + EPS) return null;
  if (u < -EPS || u > 1 + EPS) return null;
  return { x: a.start.x + r.x * t, y: a.start.y + r.y * t };
}

/** Project `p` onto the infinite line through `seg`; returns the parameter t. */
export function projectParam(p: Point2D, seg: Segment): number {
  const r = sub(seg.end, seg.start);
  const l2 = dot(r, r);
  if (l2 < EPS) return 0;
  return dot(sub(p, seg.start), r) / l2;
}

/** Closest point on segment to `p` (clamped to [start, end]). */
export function closestPointOnSegment(p: Point2D, seg: Segment): Point2D {
  const t = Math.max(0, Math.min(1, projectParam(p, seg)));
  return { x: seg.start.x + (seg.end.x - seg.start.x) * t, y: seg.start.y + (seg.end.y - seg.start.y) * t };
}

// ---------------------------------------------------------------------------
// Trim / Extend
// ---------------------------------------------------------------------------

/**
 * Trim `target` against `cutter`: shorten `target` so that the end
 * closest to `pickPoint` lies on `cutter`. If the two segments don't
 * intersect (even when extended infinitely) the original `target` is
 * returned. `pickPoint` controls *which* end gets trimmed — the one
 * nearer the user's click survives.
 */
export function trimSegment(target: Segment, cutter: Segment, pickPoint: Point2D): Segment {
  const inter = lineLineIntersection(target, cutter);
  if (!inter) return target;
  const dStart = dist(pickPoint, target.start);
  const dEnd = dist(pickPoint, target.end);
  return dStart < dEnd ? { start: target.start, end: inter } : { start: inter, end: target.end };
}

/**
 * Extend `target` so the end closest to `pickPoint` lands on the
 * extended line of `boundary`. `pickPoint` again selects which end
 * moves. If the lines are parallel, returns `target` unchanged.
 */
export function extendSegment(target: Segment, boundary: Segment, pickPoint: Point2D): Segment {
  const inter = lineLineIntersection(target, boundary);
  if (!inter) return target;
  const dStart = dist(pickPoint, target.start);
  const dEnd = dist(pickPoint, target.end);
  return dStart < dEnd ? { start: inter, end: target.end } : { start: target.start, end: inter };
}

// ---------------------------------------------------------------------------
// Fillet
// ---------------------------------------------------------------------------

export interface FilletResult {
  /** Rewritten first segment, terminating at the arc's first tangent. */
  a: Segment;
  /** Rewritten second segment, beginning at the arc's second tangent. */
  b: Segment;
  /** The arc that bridges the two trimmed segments. */
  arc: { center: Point2D; radius: number; startAngle: number; endAngle: number };
}

/**
 * Fillet two segments at their shared corner with the given radius.
 * Returns the trimmed segments + a bridging arc. The two segments
 * must share the same shared corner (one segment's endpoint touches
 * the other's). If they don't intersect or the radius is too large
 * for either segment, returns `null` and the caller should keep the
 * original geometry.
 */
export function filletSegments(a: Segment, b: Segment, radius: number): FilletResult | null {
  if (radius <= 0) return null;
  const corner = sharedCorner(a, b);
  if (!corner) return null;

  // Direction vectors going *away* from the corner along each segment.
  // We pick the endpoint farther from the corner so the fillet works
  // regardless of which end of each segment the user supplied as the
  // shared vertex.
  const farA = dist(a.start, corner.point) > dist(a.end, corner.point) ? a.start : a.end;
  const farB = dist(b.start, corner.point) > dist(b.end, corner.point) ? b.start : b.end;
  const da = normalize(sub(farA, corner.point));
  const db = normalize(sub(farB, corner.point));
  const cosTheta = Math.max(-1, Math.min(1, dot(da, db)));
  const theta = Math.acos(cosTheta);
  if (theta < EPS || Math.abs(theta - Math.PI) < EPS) return null;

  const setback = radius / Math.tan(theta / 2);
  if (setback <= 0) return null;
  if (setback > dist(corner.point, farA)) return null;
  if (setback > dist(corner.point, farB)) return null;

  const tangentA = add(corner.point, scale(da, setback));
  const tangentB = add(corner.point, scale(db, setback));

  // Arc center: along the angle bisector at distance r/sin(theta/2).
  const bisector = normalize(add(da, db));
  const centerOffset = radius / Math.sin(theta / 2);
  const center = add(corner.point, scale(bisector, centerOffset));

  const startAngle = angleOf(sub(tangentA, center));
  const endAngle = angleOf(sub(tangentB, center));

  // Replace whichever end of each segment was the shared corner with the
  // tangent point. We compare by distance so callers don't need to keep
  // object identity stable.
  const aStartIsCorner = dist(a.start, corner.point) <= dist(a.end, corner.point);
  const bStartIsCorner = dist(b.start, corner.point) <= dist(b.end, corner.point);
  const newA: Segment = aStartIsCorner
    ? { start: tangentA, end: a.end }
    : { start: a.start, end: tangentA };
  const newB: Segment = bStartIsCorner
    ? { start: tangentB, end: b.end }
    : { start: b.start, end: tangentB };

  return { a: newA, b: newB, arc: { center, radius, startAngle, endAngle } };
}

function sharedCorner(a: Segment, b: Segment): { point: Point2D } | null {
  const candidates: Array<Point2D> = [a.start, a.end];
  for (const p of candidates) {
    if (dist(p, b.start) < 1 || dist(p, b.end) < 1) return { point: p };
  }
  return null;
}

function angleOf(p: Point2D): number {
  return (Math.atan2(p.y, p.x) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Polygon helpers (used by hatch + closed polylines)
// ---------------------------------------------------------------------------

export function polygonArea(points: Point2D[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const j = (i + 1) % points.length;
    area += points[i]!.x * points[j]!.y - points[j]!.x * points[i]!.y;
  }
  return Math.abs(area) / 2;
}

export function polygonBounds(points: Point2D[]): { minX: number; minY: number; maxX: number; maxY: number } {
  if (points.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

// ---------------------------------------------------------------------------
// Sketch on a 3D plane (T-W3b) — millimetres, Y-up world (matches Three.js)
// ---------------------------------------------------------------------------

export interface Vec3Mm {
  x: number;
  y: number;
  z: number;
}

const V3_EPS = 1e-9;

export function normalize3mm(v: Vec3Mm): Vec3Mm {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/**
 * Builds an orthonormal tangent basis (u, v) on the plane perpendicular to
 * `normal`. Convention: u × v ≈ normal (right-handed).
 */
export function buildSketchPlaneBasis(normal: Vec3Mm): { u: Vec3Mm; v: Vec3Mm } {
  const n = normalize3mm(normal);
  let ax = 1;
  let ay = 0;
  let az = 0;
  if (Math.abs(n.y) > 0.95) {
    ax = 0;
    ay = 0;
    az = 1;
  }
  const up: Vec3Mm = { x: ax, y: ay, z: az };
  const cross = (a: Vec3Mm, b: Vec3Mm): Vec3Mm => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  let u = cross(up, n);
  const ul = Math.hypot(u.x, u.y, u.z) || 1;
  u = { x: u.x / ul, y: u.y / ul, z: u.z / ul };
  let v = cross(n, u);
  const vl = Math.hypot(v.x, v.y, v.z) || 1;
  v = { x: v.x / vl, y: v.y / vl, z: v.z / vl };
  return { u, v };
}

/** Project world point P (mm) onto plane (O, u, v) with orthonormal u, v. */
export function worldToPlaneUv(O: Vec3Mm, u: Vec3Mm, v: Vec3Mm, P: Vec3Mm): { u: number; v: number } {
  const dx = P.x - O.x;
  const dy = P.y - O.y;
  const dz = P.z - O.z;
  return { u: dx * u.x + dy * u.y + dz * u.z, v: dx * v.x + dy * v.y + dz * v.z };
}

export function circumcircle2d(a: Point2D, b: Point2D, c: Point2D): { cx: number; cy: number; r: number } | null {
  const ax = a.x;
  const ay = a.y;
  const bx = b.x;
  const by = b.y;
  const cx = c.x;
  const cy = c.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < V3_EPS) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  if (!Number.isFinite(r) || r < V3_EPS) return null;
  return { cx: ux, cy: uy, r };
}

function angleWrap(t: number): number {
  let u = t;
  while (u < 0) u += 2 * Math.PI;
  while (u >= 2 * Math.PI) u -= 2 * Math.PI;
  return u;
}

/** True if moving CCW from `from` to `to` passes through `mid` (inclusive). */
function ccwArcContains(from: number, to: number, mid: number): boolean {
  const span = angleWrap(to - from);
  const hit = angleWrap(mid - from);
  return hit >= -1e-9 && hit <= span + 1e-9;
}

/** Axis-aligned footprint (u,v mm) covering the minor arc through three plane points. */
export function arcUvAabbThroughThreePoints(a: Point2D, b: Point2D, c: Point2D): { minU: number; maxU: number; minV: number; maxV: number } | null {
  const cc = circumcircle2d(a, b, c);
  if (!cc) return null;
  const { cx, cy, r } = cc;
  const ta = angleWrap(Math.atan2(a.y - cy, a.x - cx));
  const tb = angleWrap(Math.atan2(b.y - cy, b.x - cx));
  const tc = angleWrap(Math.atan2(c.y - cy, c.x - cx));
  let start = ta;
  let end = tc;
  if (!ccwArcContains(ta, tc, tb)) {
    start = tc;
    end = ta;
  }
  const span = angleWrap(end - start);
  const steps = 40;
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = angleWrap(start + (span * i) / steps);
    pts.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
  }
  const bbx = polygonBounds(pts);
  return { minU: bbx.minX, maxU: bbx.maxX, minV: bbx.minY, maxV: bbx.maxY };
}

export function rectUvFromOppositeCorners(p0: Point2D, p1: Point2D): { minU: number; maxU: number; minV: number; maxV: number } {
  return {
    minU: Math.min(p0.x, p1.x),
    maxU: Math.max(p0.x, p1.x),
    minV: Math.min(p0.y, p1.y),
    maxV: Math.max(p0.y, p1.y),
  };
}

export function circleUvAabb(center: Point2D, radius: number): { minU: number; maxU: number; minV: number; maxV: number } {
  const r = Math.max(radius, V3_EPS);
  return {
    minU: center.x - r,
    maxU: center.x + r,
    minV: center.y - r,
    maxV: center.y + r,
  };
}

// ---------------------------------------------------------------------------
// Sketch profile sampling (T-W3b — fix for arc/circle non-box footprints).
// Each returns an **open** ring (last point ≠ first); callers close as needed.
// ---------------------------------------------------------------------------

/**
 * Closed rectangle profile in CCW order from two opposite corners.
 * Always 4 unique points.
 */
export function rectProfile(p0: Point2D, p1: Point2D): Point2D[] {
  const minX = Math.min(p0.x, p1.x);
  const maxX = Math.max(p0.x, p1.x);
  const minY = Math.min(p0.y, p1.y);
  const maxY = Math.max(p0.y, p1.y);
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

/**
 * Closed circle profile sampled into `segments` points (default 48). The
 * resulting polygon's AABB matches the inscribed-square bound of the circle.
 */
export function circleProfile(center: Point2D, radius: number, segments = 48): Point2D[] {
  const n = Math.max(8, Math.floor(segments));
  const r = Math.max(radius, V3_EPS);
  const pts: Point2D[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = (2 * Math.PI * i) / n;
    pts.push({ x: center.x + r * Math.cos(t), y: center.y + r * Math.sin(t) });
  }
  return pts;
}

/**
 * Closed pie-slice profile for the minor arc through three plane points
 * (start → mid → end). The polygon samples the arc and connects the
 * endpoints back through the centre, producing a "pizza-slice" footprint
 * that extrudes into a curved wedge — much closer to user intent than the
 * earlier AABB approximation. Returns null if the three points are colinear.
 */
export function arcSliceProfileThroughThreePoints(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  segments = 32
): Point2D[] | null {
  const cc = circumcircle2d(a, b, c);
  if (!cc) return null;
  const { cx, cy, r } = cc;
  const ta = angleWrap(Math.atan2(a.y - cy, a.x - cx));
  const tb = angleWrap(Math.atan2(b.y - cy, b.x - cx));
  const tc = angleWrap(Math.atan2(c.y - cy, c.x - cx));
  let start = ta;
  let end = tc;
  if (!ccwArcContains(ta, tc, tb)) {
    start = tc;
    end = ta;
  }
  const span = angleWrap(end - start);
  const n = Math.max(6, Math.floor(segments));
  const pts: Point2D[] = [{ x: cx, y: cy }];
  for (let i = 0; i <= n; i += 1) {
    const t = start + (span * i) / n;
    pts.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
  }
  return pts;
}
