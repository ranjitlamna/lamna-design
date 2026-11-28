import type { Point2D, Space } from '@lamna/types';

/**
 * Build the ordered ring of vertices for a room from its walls.
 *
 * Walks the wall graph: starts at any endpoint and follows the wall whose
 * other endpoint is the nearest unvisited vertex. Handles L-shapes and
 * irregular polygons (no min/max bounding-box assumption).
 */
export function roomPolygon(space: Pick<Space, 'walls'>, eps = 1): Point2D[] {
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

