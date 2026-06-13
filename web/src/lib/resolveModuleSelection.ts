import type { DesignState, Module } from '@lamna/types';
import { planElevationBand } from './planElevationBand';

type DesignRoom = DesignState['rooms'][number];

/** Find a module and its room anywhere in the design (selection may outlive room switch). */
export function resolveModuleInDesign(
  state: DesignState,
  moduleId: string | null | undefined
): { room: DesignRoom; module: Module } | null {
  if (!moduleId) return null;
  for (const room of state.rooms) {
    const mod = room.modules.find((m) => m.id === moduleId);
    if (mod) return { room, module: mod };
  }
  return null;
}

function boxesTouchOrNear(a: Module, b: Module, gapMm = 80): boolean {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.depth;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.depth;
  return a.x - gapMm <= bx2 && ax2 + gapMm >= b.x && a.y - gapMm <= by2 && ay2 + gapMm >= b.y;
}

/** Adjacent modules in the same elevation band (typical base or wall run). */
export function modulesOnSameWallRun(room: DesignRoom, anchorModuleId: string): Module[] {
  const byId = new Map(room.modules.map((m) => [m.id, m]));
  const anchor = byId.get(anchorModuleId);
  if (!anchor) return [];
  const band = planElevationBand(anchor.type);
  const pool = room.modules.filter((m) => planElevationBand(m.type) === band);
  const visited = new Set<string>();
  const queue = [anchorModuleId];
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const m = byId.get(id);
    if (!m) continue;
    for (const other of pool) {
      if (!visited.has(other.id) && boxesTouchOrNear(m, other)) {
        queue.push(other.id);
      }
    }
  }
  return [...visited].map((id) => byId.get(id)!);
}
