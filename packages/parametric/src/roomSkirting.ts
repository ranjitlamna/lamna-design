import type { Space } from '@lamna/types';
import { isArcWall } from './arcs.js';
import { closedRoomBoundary } from './layoutConflicts.js';
import { pointInPolygon } from './placementWarnings.js';
import { wallSolidChords } from './wallSolids.js';

function skirtingRuns(wall: Space['walls'][number], room: Pick<Space, 'doors' | 'windows'>, height: number) {
  const runs: { chord: ReturnType<typeof wallSolidChords>[number]['chord']; end: number }[] = [];
  const merge = !isArcWall(wall);
  for (const { chord, station, span } of wallSolidChords(wall, room.doors ?? [], room.windows ?? [])) {
    if (chord.bottom !== 0) continue;
    const clipped = { ...chord, height: Math.min(chord.height, height) };
    const previous = runs.at(-1);
    // A raised opening splits the wall solid but does not interrupt a strip that fits below it.
    if (merge && previous && Math.abs(previous.end - station) < 1e-6 && previous.chord.height === clipped.height) {
      previous.chord.length += clipped.length;
      previous.end = station + span;
    } else {
      runs.push({ chord: clipped, end: station + span });
    }
  }
  return runs.map(run => run.chord);
}

/** Painted wall skirting sits on the finished inside face and stops at floor-level openings. */
export function roomSkirting(room: Pick<Space, 'walls' | 'windows' | 'doors' | 'wallSkirting'>) {
  const setting = room.wallSkirting;
  if (!setting?.heightMm) return [];
  const polygon = closedRoomBoundary(room)?.map(([x,y]) => ({x,y}));
  if (!polygon) return [];
  return room.walls.flatMap(wall => skirtingRuns(wall, room, setting.heightMm).flatMap((span, i) => {
    const a = span.angleDeg * Math.PI / 180, nx = -Math.sin(a), ny = Math.cos(a);
    const cx = span.x + span.length * Math.cos(a) / 2, cy = span.z + span.length * Math.sin(a) / 2;
    const side = pointInPolygon({x:cx + nx * (wall.thickness / 2 + 1), y:cy + ny * (wall.thickness / 2 + 1)}, polygon) ? 1 : -1;
    const h = span.height, cap = Math.min(3, h / 2);
    return [{depth:12, height:h-cap, bottom:0},{depth:9, height:cap, bottom:h-cap}].map((strip,j) => {
      const offset = side * (wall.thickness / 2 + strip.depth / 2);
      return {key:`skirting-${wall.id}-${i}-${j}`, x:cx + offset * nx - span.length / 2,
        z:cy + offset * ny - strip.depth / 2, y:strip.bottom + strip.height / 2, width:span.length,
        depth:strip.depth, height:strip.height, rotation:span.angleDeg, color:setting.color};
    });
  }));
}
