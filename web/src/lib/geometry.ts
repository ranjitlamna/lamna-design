import type { Point2D, Space, Wall } from '@lamna/types';

/**
 * Build the ordered ring of vertices for a room from its walls.
 *
 * Walks the wall graph: starts at any endpoint and follows the wall whose
 * other endpoint is the nearest unvisited vertex. Handles L-shapes and
 * irregular polygons (no min/max bounding-box assumption).
 */
export function roomPolygon(space: Space, eps = 1): Point2D[] {
  const walls = space.walls;
  if (walls.length === 0) return [];
  const adj = new Map<string, { other: Point2D; wallId: string }[]>();
  const key = (p: Point2D) => `${Math.round(p.x / eps) * eps},${Math.round(p.y / eps) * eps}`;
  for (const w of walls) {
    const a = key(w.start);
    const b = key(w.end);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ other: w.end, wallId: w.id });
    adj.get(b)!.push({ other: w.start, wallId: w.id });
  }

  // Pick a deterministic starting vertex (smallest key).
  const startKey = [...adj.keys()].sort()[0]!;
  const result: Point2D[] = [];
  const visited = new Set<string>();
  let currentKey = startKey;
  let prevKey: string | null = null;
  while (!visited.has(currentKey)) {
    visited.add(currentKey);
    const [xs, ys] = currentKey.split(',');
    result.push({ x: Number(xs), y: Number(ys) });
    const neighbours = adj.get(currentKey) ?? [];
    const next = neighbours.find((n) => key(n.other) !== prevKey);
    if (!next) break;
    prevKey = currentKey;
    currentKey = key(next.other);
  }
  return result;
}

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
