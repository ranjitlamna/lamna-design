import type { Module, Space } from '@lamna/types';
import type { ContourOutlineMm, ShapedCutlistRow } from '@lamna/parametric';
import { generateCutlist } from '@lamna/parametric';

/** Back-panel jaali holes derived from CSG subtract ops (production cutlist path). */
export function moduleJaaliHoles(mod: Module, room: Space): ContourOutlineMm[] {
  const rows = generateCutlist([mod], undefined, room.sweepSolids ?? []);
  const back = rows.find((r) => r.panel.toLowerCase().includes('back panel')) as
    | ShapedCutlistRow
    | undefined;
  return back?.shape?.holesMm ?? [];
}

export function totalJaaliHolesInRoom(room: Space): number {
  let n = 0;
  for (const mod of room.modules) n += moduleJaaliHoles(mod, room).length;
  return n;
}

/** Plan-view footprint of a hole on the module back edge (module-local mm). */
export function holePlanRect(
  hole: ContourOutlineMm,
  moduleDepth: number,
  markDepth = 48
): { x: number; y: number; width: number; height: number } {
  let minU = Infinity;
  let maxU = -Infinity;
  for (const [u] of hole) {
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
  }
  if (!Number.isFinite(minU)) return { x: 0, y: moduleDepth - markDepth, width: 0, height: markDepth };
  return {
    x: minU,
    y: Math.max(0, moduleDepth - markDepth),
    width: Math.max(8, maxU - minU),
    height: markDepth,
  };
}
