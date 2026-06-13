import type { DesignState, Module, Space } from '@lamna/types';
import { moduleFootprintInsidePolygon } from '@lamna/parametric';
import { WALKTHROUGH_DESIGN_STATE } from '../fixtures/walkthrough-design';

/** Minimal room ring builder for e2e bounds checks (mirrors web/src/lib/geometry.ts). */
function roomPolygon(space: Space, eps = 1): { x: number; y: number }[] {
  const walls = space.walls;
  if (walls.length === 0) return [];
  const adj = new Map<string, { other: { x: number; y: number } }[]>();
  const key = (p: { x: number; y: number }) =>
    `${Math.round(p.x / eps) * eps},${Math.round(p.y / eps) * eps}`;
  for (const w of walls) {
    const a = key(w.start);
    const b = key(w.end);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ other: w.end });
    adj.get(b)!.push({ other: w.start });
  }
  const startKey = [...adj.keys()].sort()[0]!;
  const result: { x: number; y: number }[] = [];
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

export function moduleInsideRoom(module: Module, room: Space): boolean {
  const polygon = roomPolygon(room);
  return moduleFootprintInsidePolygon(module, polygon);
}

export function assertDesignModulesInsideRooms(state: DesignState = WALKTHROUGH_DESIGN_STATE) {
  for (const room of state.rooms) {
    for (const mod of room.modules) {
      if (!moduleInsideRoom(mod, room)) {
        throw new Error(
          `Module ${mod.id} in ${room.name} exits room polygon at (${mod.x}, ${mod.y})`
        );
      }
    }
  }
}
