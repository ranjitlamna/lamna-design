import type { Space } from '@lamna/types';
import { drawingWallIndices, wallLetter } from './openingSetout.js';
import { drawingPlanExtents } from './planDrawScale.js';

export function drawingSetoutDatum(room: Space) {
  if (room.setoutDatum) return { datum: room.setoutDatum.position, datumName: room.setoutDatum.name };
  const indices = drawingWallIndices(room.walls);
  const wall = room.walls.reduce<Space['walls'][number] | undefined>((best, candidate) =>
    !best || indices.get(candidate.id)! < indices.get(best.id)! ? candidate : best, undefined);
  const datum = wall?.start ?? { x: 0, y: 0 };
  const datumName = wall ? 'Wall ' + wallLetter(indices.get(wall.id)!) + ' start' : 'Model origin';
  return { datum, datumName };
}

/** Preserve the existing project schedule numbering, including positions reserved by hidden fixtures. */
export function lightSetout(room: Space, allRooms: Space[]) {
  let offset = 0;
  for (const other of allRooms) {
    if (other.id === room.id) break;
    offset += other.lights?.length ?? 0;
  }
  const { datum, datumName } = drawingSetoutDatum(room);
  const fixtures = (room.lights ?? []).flatMap((fixture, i) => {
    if (fixture.hidden) return [];
    const linear = ['track', 'strip', 'cove'].includes(fixture.kind) && fixture.length;
    return [{ fixture, tag: 'L-' + String(fixture.drawingNumber ?? (offset + i + 1)).padStart(2, '0'),
      halfWidth: linear ? linear / 2 : 100, halfHeight: linear ? 30 : 100, linear: !!linear,
      dx: fixture.x - datum.x, dy: fixture.y - datum.y }];
  });
  return { datum, datumName, fixtures };
}

export function lightingPlanExtents(room: Space) {
  const bounds = drawingPlanExtents({ walls: room.walls, modules: [], setoutDatum: room.setoutDatum });
  let minX = bounds.minX, minY = bounds.minY, maxX = minX + bounds.width, maxY = minY + bounds.height;
  for (const { fixture: f, halfWidth: w, halfHeight: h, tag } of lightSetout(room, [room]).fixtures) {
    minX = Math.min(minX, f.x - w); minY = Math.min(minY, f.y - h - 130);
    maxX = Math.max(maxX, f.x + w + 80 + tag.length * 85); maxY = Math.max(maxY, f.y + h);
  }
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}
