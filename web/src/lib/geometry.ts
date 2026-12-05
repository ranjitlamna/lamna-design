import type { Point2D, Space, Wall } from '@lamna/types';

import { roomPolygon } from '@lamna/parametric';
export { roomPolygon };

/** Standard ray-cast point-in-polygon. */
export function pointInPolygon(p: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    const intersect =
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || Number.EPSILON) + a.x;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInRoom(p: Point2D, space: Space): boolean {
  return pointInPolygon(p, roomPolygon(space));
}

function signedArea(poly: Point2D[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function samePoint(a: Point2D, b: Point2D, eps = 1): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}

/** Centreline area from the wall axes, and the clear area inside the wall faces. */
export function roomFaceAreas(space: Space): { centrelineM2: number; insideM2: number } | null {
  const poly = roomPolygon(space);
  if (poly.length < 3) return null;
  const centrelineM2 = Math.abs(signedArea(poly)) / 1_000_000;
  const inside = insetRoomRing(poly, space.walls);
  const insideM2 = inside.length >= 3 ? Math.abs(signedArea(inside)) / 1_000_000 : centrelineM2;
  return { centrelineM2, insideM2 };
}

export function insetRoomRing(poly: Point2D[], walls: Wall[]): Point2D[] {
  const signed = signedArea(poly);
  const inward = signed > 0 ? 1 : -1;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    const wall = walls.find(
      (w) =>
        (samePoint(w.start, a) && samePoint(w.end, b)) || (samePoint(w.start, b) && samePoint(w.end, a))
    );
    const dist = (wall?.thickness ?? 0) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = ((-dy) / len) * dist * inward;
    const ny = (dx / len) * dist * inward;
    return { p: { x: a.x + nx, y: a.y + ny }, d: { x: dx, y: dy } };
  });
  const out: Point2D[] = [];
  for (let i = 0; i < lines.length; i++) {
    const prev = lines[(i - 1 + lines.length) % lines.length]!;
    const cur = lines[i]!;
    const det = prev.d.x * cur.d.y - prev.d.y * cur.d.x;
    if (Math.abs(det) < 1e-6) {
      out.push(cur.p);
      continue;
    }
    const t = ((cur.p.x - prev.p.x) * cur.d.y - (cur.p.y - prev.p.y) * cur.d.x) / det;
    out.push({ x: prev.p.x + t * prev.d.x, y: prev.p.y + t * prev.d.y });
  }
  return out;
}

/** Outward-facing unit normal for a wall (treat polygon as CCW). */
function wallNormal(w: Wall): Point2D {
  const dx = w.end.x - w.start.x;
  const dy = w.end.y - w.start.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dy / len, y: -dx / len };
}

export type ElevationView = 'front' | 'back' | 'left' | 'right';

const VIEW_DIRS: Record<ElevationView, Point2D> = {
  front: { x: 0, y: -1 },
  back: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/**
 * Pick the wall that best faces the given elevation view direction.
 * Replaces the legacy min/max picker which only worked for axis-aligned rectangles.
 */
export function pickWallForView(space: Space, view: ElevationView): Wall | null {
  if (space.walls.length === 0) return null;
  const dir = VIEW_DIRS[view];
  let best: Wall | null = null;
  let bestDot = -Infinity;
  for (const w of space.walls) {
    const n = wallNormal(w);
    const dot = n.x * dir.x + n.y * dir.y;
    if (dot > bestDot) {
      bestDot = dot;
      best = w;
    }
  }
  return best;
}

/** Elevation facing whose view direction best aligns with the wall outward normal. */
export function bestElevationFacingForWall(wall: Wall): ElevationView {
  const n = wallNormal(wall);
  let best: ElevationView = 'front';
  let bestDot = -Infinity;
  const facings = Object.keys(VIEW_DIRS) as ElevationView[];
  for (const f of facings) {
    const d = VIEW_DIRS[f];
    const dot = n.x * d.x + n.y * d.y;
    if (dot > bestDot) {
      bestDot = dot;
      best = f;
    }
  }
  return best;
}
