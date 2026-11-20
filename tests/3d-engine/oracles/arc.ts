/**
 * Analytic arc-wall oracle, derived from the schema contract in
 * `packages/types/src/design.ts` (WallSchema): `arc.bulge` is the signed
 * sagitta; positive bows to the right of start→end in +y-down plan space,
 * i.e. apex = chordMid + n̂·bulge with n̂ = (-dy, dx)/|chord|.
 * Written independently of `packages/parametric/src/arcs.ts`.
 */
import type { Point2D, Wall } from '@lamna/types';

export interface ArcOracle {
  centre: Point2D;
  radius: number;
  /** Central angle (radians, > 0). */
  theta: number;
  arcLength: number;
  chord: number;
  apex: Point2D;
  /** Point at arc-length `d` from `start`. */
  pointAt(d: number): Point2D;
}

export function arcOracle(start: Point2D, end: Point2D, bulge: number): ArcOracle {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  const nx = -dy / chord;
  const ny = dx / chord;
  const s = Math.abs(bulge);
  const radius = (chord * chord) / (8 * s) + s / 2;
  const theta = 4 * Math.atan((2 * s) / chord);
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const apex = { x: mid.x + nx * bulge, y: mid.y + ny * bulge };
  const sign = Math.sign(bulge);
  const centre = { x: apex.x - nx * sign * radius, y: apex.y - ny * sign * radius };
  const a0 = Math.atan2(start.y - centre.y, start.x - centre.x);
  const aApex = Math.atan2(apex.y - centre.y, apex.x - centre.x);
  // Direction of travel: whichever way reaches the apex after theta/2.
  const norm = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const dir = Math.abs(norm(a0 + theta / 2 - aApex)) < 1e-6 ? 1 : -1;
  return {
    centre,
    radius,
    theta,
    arcLength: radius * theta,
    chord,
    apex,
    pointAt(d: number) {
      const a = a0 + dir * (d / radius);
      return { x: centre.x + radius * Math.cos(a), y: centre.y + radius * Math.sin(a) };
    },
  };
}

export interface ArcCase {
  name: string;
  /** Central angle in degrees. */
  deg: number;
  radius: number;
}

/** Build an arc wall of central angle `deg` and radius `r` centred at `c`. */
export function arcWallFor(id: string, deg: number, r: number, c: Point2D = { x: 5000, y: 5000 }): Wall {
  const theta = (deg * Math.PI) / 180;
  // Symmetric about +y-down "north": start at angle (-π/2 - θ/2), end at (-π/2 + θ/2).
  const a0 = -Math.PI / 2 - theta / 2;
  const a1 = -Math.PI / 2 + theta / 2;
  const start = { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) };
  const end = { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) };
  // Apex at angle -π/2 (north of centre). Bulge sign: apex side relative to n̂.
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  const nx = -dy / chord;
  const ny = dx / chord;
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const apex = { x: c.x, y: c.y - r };
  const bulge = (apex.x - mid.x) * nx + (apex.y - mid.y) * ny;
  return { id, start, end, height: 2700, thickness: 120, shape: 'arc', arc: { bulge } };
}

export const ARC_CASES: ArcCase[] = [
  { name: 'quarter R1500', deg: 90, radius: 1500 },
  { name: 'quarter R3000', deg: 90, radius: 3000 },
  { name: 'semicircle R1500', deg: 180, radius: 1500 },
  { name: 'semicircle R3000', deg: 180, radius: 3000 },
  { name: 'major 270° R1500', deg: 270, radius: 1500 },
  { name: 'major 270° R3000', deg: 270, radius: 3000 },
];
