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
