import type { Point2D, Wall } from '@lamna/types';

/**
 * Arc-wall geometry helpers.
 *
 * An arc wall stores `start`, `end`, and a signed `arc.bulge` value: the
 * perpendicular distance from the chord midpoint to the arc apex, in mm.
 * Positive bulge bows to the *right* of the chord direction (matching screen
 * conventions where +y points down).
 */

export interface ArcGeometry {
  centre: Point2D;
  radius: number;
  startAngle: number;
  endAngle: number;
  /** True if the arc sweeps counter-clockwise from startAngle to endAngle. */
  ccw: boolean;
}

export function isArcWall(w: Wall): w is Wall & { arc: { bulge: number }; shape: 'arc' } {
  return w.shape === 'arc' && !!w.arc && Number.isFinite(w.arc.bulge);
}

/** Compute centre/radius/sweep for an arc wall. Returns null for zero bulge. */
export function arcGeometry(w: Wall): ArcGeometry | null {
  if (!isArcWall(w)) return null;
  const dx = w.end.x - w.start.x;
  const dy = w.end.y - w.start.y;
  const chord = Math.hypot(dx, dy);
  const bulge = w.arc.bulge;
  if (chord === 0 || bulge === 0) return null;
  const sagitta = bulge;
  const radius = (chord * chord + 4 * sagitta * sagitta) / (8 * Math.abs(sagitta));
  const mx = (w.start.x + w.end.x) / 2;
  const my = (w.start.y + w.end.y) / 2;
  // Perpendicular to chord, pointing away from apex
  const nx = -dy / chord;
  const ny = dx / chord;
  const distCentreToChord = radius - Math.abs(sagitta);
  const sign = bulge >= 0 ? -1 : 1;
  const centre = {
    x: mx + nx * distCentreToChord * sign,
    y: my + ny * distCentreToChord * sign,
  };
  const startAngle = Math.atan2(w.start.y - centre.y, w.start.x - centre.x);
  const endAngle = Math.atan2(w.end.y - centre.y, w.end.x - centre.x);
  return { centre, radius, startAngle, endAngle, ccw: bulge < 0 };
}

/** Sample N points along the arc (or chord, for straight walls). */
export function sampleWall(w: Wall, segments = 24): Point2D[] {
  if (!isArcWall(w)) return [{ ...w.start }, { ...w.end }];
  const g = arcGeometry(w);
  if (!g) return [{ ...w.start }, { ...w.end }];
  const out: Point2D[] = [];
  let a0 = g.startAngle;
  let a1 = g.endAngle;
  if (g.ccw && a1 < a0) a1 += 2 * Math.PI;
  if (!g.ccw && a1 > a0) a1 -= 2 * Math.PI;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = a0 + (a1 - a0) * t;
    out.push({ x: g.centre.x + g.radius * Math.cos(a), y: g.centre.y + g.radius * Math.sin(a) });
  }
  return out;
}

/** Length along the wall (chord for straight, arc length for curved). */
export function wallLength(w: Wall): number {
  if (!isArcWall(w)) return Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  const g = arcGeometry(w);
  if (!g) return Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  let sweep = g.endAngle - g.startAngle;
  if (g.ccw && sweep < 0) sweep += 2 * Math.PI;
  if (!g.ccw && sweep > 0) sweep -= 2 * Math.PI;
  return g.radius * Math.abs(sweep);
}

/**
 * Point on the wall at distance `d` mm measured from `start` along the wall
 * (straight chord for non-arc walls, true arc length for arc walls). Also
 * returns the plan tangent angle (radians, CCW from +X) used by 3D
 * extrusion / opening placement.
 */
export function wallPointAtDistance(w: Wall, d: number): { x: number; y: number; tangent: number } {
  const L = wallLength(w);
  if (L < 1e-9) {
    return { x: w.start.x, y: w.start.y, tangent: Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x) };
  }
  const clamped = Math.max(0, Math.min(L, d));
  if (!isArcWall(w)) {
    const t = clamped / L;
    const x = w.start.x + (w.end.x - w.start.x) * t;
    const y = w.start.y + (w.end.y - w.start.y) * t;
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    return { x, y, tangent: Math.atan2(dy, dx) };
  }
  const g = arcGeometry(w);
  if (!g) {
    const t = clamped / L;
    const x = w.start.x + (w.end.x - w.start.x) * t;
    const y = w.start.y + (w.end.y - w.start.y) * t;
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    return { x, y, tangent: Math.atan2(dy, dx) };
  }
  let a0 = g.startAngle;
  let a1 = g.endAngle;
  if (g.ccw && a1 < a0) a1 += 2 * Math.PI;
  if (!g.ccw && a1 > a0) a1 -= 2 * Math.PI;
  const sweep = a1 - a0;
  const frac = clamped / L;
  const a = a0 + sweep * frac;
  const x = g.centre.x + g.radius * Math.cos(a);
  const y = g.centre.y + g.radius * Math.sin(a);
  const tx = (-Math.sin(a) * g.radius * sweep) / L;
  const ty = (Math.cos(a) * g.radius * sweep) / L;
  return { x, y, tangent: Math.atan2(ty, tx) };
}

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function unwrapSweep(g: ArcGeometry): { a0: number; a1: number } {
  let a0 = g.startAngle;
  let a1 = g.endAngle;
  if (g.ccw && a1 < a0) a1 += 2 * Math.PI;
  if (!g.ccw && a1 > a0) a1 -= 2 * Math.PI;
  return { a0, a1 };
}

function clampAngleToSweep(ang: number, a0: number, a1: number): number {
  const twoPi = 2 * Math.PI;
  if (a1 >= a0) {
    let a = ang;
    while (a < a0) a += twoPi;
    while (a > a0 + twoPi) a -= twoPi;
    if (a > a1) {
      const d0 = Math.abs(((ang - a0 + Math.PI) % twoPi) - Math.PI);
      const d1 = Math.abs(((ang - a1 + Math.PI) % twoPi) - Math.PI);
      return d0 <= d1 ? a0 : a1;
    }
    return a;
  }
  let a = ang;
  while (a > a0) a -= twoPi;
  while (a < a0 - twoPi) a += twoPi;
  if (a < a1) {
    const d0 = Math.abs(((ang - a0 + Math.PI) % twoPi) - Math.PI);
    const d1 = Math.abs(((ang - a1 + Math.PI) % twoPi) - Math.PI);
    return d0 <= d1 ? a0 : a1;
  }
  return a;
}

/** Signed chord sagitta (mm) for the circular arc A→B through `through`. Null if collinear. */
export function bulgeFromThreePoints(start: Point2D, end: Point2D, through: Point2D): number | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return null;
  const side = cross2(dx, dy, through.x - start.x, through.y - start.y);
  if (Math.abs(side) < 1e-6) return null;
  const d = 2 * (start.x * (end.y - through.y) + end.x * (through.y - start.y) + through.x * (start.y - end.y));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = start.x * start.x + start.y * start.y;
  const b2 = end.x * end.x + end.y * end.y;
  const c2 = through.x * through.x + through.y * through.y;
  const ox = (a2 * (end.y - through.y) + b2 * (through.y - start.y) + c2 * (start.y - end.y)) / d;
  const oy = (a2 * (through.x - end.x) + b2 * (start.x - through.x) + c2 * (end.x - start.x)) / d;
  const radius = Math.hypot(start.x - ox, start.y - oy);
  const mx = (start.x + end.x) / 2;
  const my = (start.y + end.y) / 2;
  const distCentreToChord = Math.hypot(ox - mx, oy - my);
  const centreSide = cross2(dx, dy, ox - start.x, oy - start.y);
  const sagitta = Math.sign(centreSide) === Math.sign(side) ? radius + distCentreToChord : radius - distCentreToChord;
  return Math.sign(side) * sagitta;
}

/** Minor-arc sagitta for chord length + radius. Null if R < chord/2. */
export function minorSagittaFromRadius(chord: number, radius: number): number | null {
  if (!(radius > 0) || !(chord > 0) || radius * 2 + 1e-6 < chord) return null;
  const half = chord / 2;
  const inner = radius * radius - half * half;
  if (inner < 0) return null;
  return radius - Math.sqrt(inner);
}

/** Signed bulge for a typed radius; sign from which side `sidePoint` sits on the chord. */
export function signedBulgeFromRadius(
  start: Point2D,
  end: Point2D,
  radius: number,
  sidePoint: Point2D
): number | null {
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  const sagitta = minorSagittaFromRadius(chord, radius);
  if (sagitta == null || sagitta < 1e-6) return null;
  const side = cross2(end.x - start.x, end.y - start.y, sidePoint.x - start.x, sidePoint.y - start.y);
  return (side === 0 ? 1 : Math.sign(side)) * sagitta;
}

export interface ClosestOnWall {
  x: number;
  y: number;
  offsetAlong: number;
  distance: number;
  tangent: number;
}

/** Closest point on the wall (chord or true arc) plus arc-length offset from start. */
export function closestPointOnWall(w: Wall, p: Point2D): ClosestOnWall {
  if (!isArcWall(w)) {
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) {
      return {
        x: w.start.x,
        y: w.start.y,
        offsetAlong: 0,
        distance: Math.hypot(p.x - w.start.x, p.y - w.start.y),
        tangent: 0,
      };
    }
    let t = ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / (len * len);
    t = Math.max(0, Math.min(1, t));
    const x = w.start.x + t * dx;
    const y = w.start.y + t * dy;
    return {
      x,
      y,
      offsetAlong: t * len,
      distance: Math.hypot(p.x - x, p.y - y),
      tangent: Math.atan2(dy, dx),
    };
  }
  const g = arcGeometry(w);
  if (!g) return closestPointOnWall({ ...w, shape: 'straight', arc: undefined }, p);
  const { a0, a1 } = unwrapSweep(g);
  const ang = Math.atan2(p.y - g.centre.y, p.x - g.centre.x);
  const a = clampAngleToSweep(ang, a0, a1);
  const x = g.centre.x + g.radius * Math.cos(a);
  const y = g.centre.y + g.radius * Math.sin(a);
  const L = wallLength(w);
  const sweep = a1 - a0;
  const frac = Math.abs(sweep) < 1e-12 ? 0 : (a - a0) / sweep;
  const at = wallPointAtDistance(w, frac * L);
  return {
    x,
    y,
    offsetAlong: frac * L,
    distance: Math.hypot(p.x - x, p.y - y),
    tangent: at.tangent,
  };
}
