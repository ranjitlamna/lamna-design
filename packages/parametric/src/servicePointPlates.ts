import type { Space, Wall } from '@lamna/types';
import { isArcWall, wallLength, wallPointAtDistance } from './arcs.js';
import { closedRoomBoundary } from './layoutConflicts.js';
import { wallInsideSide, wallSolidChords } from './wallSolids.js';

type Room = Pick<Space, 'walls' | 'doors' | 'windows' | 'servicePoints'>;
type Point = NonNullable<Space['servicePoints']>[number];

/** Generic presentation plates. The service point schedule remains the drawing authority. */
export function servicePointPlate(room: Room, wall: Wall, point: Point) {
  if (wall.hidden || isArcWall(wall)) return [];
  const length = wallLength(wall);
  if (length <= 0) return [];
  const dx = (wall.end.x - wall.start.x) / length;
  const dy = (wall.end.y - wall.start.y) / length;
  const offset = (point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy;
  const y = point.heightAboveFinishedFloorMm;
  const size = 86;
  const solid = wallSolidChords(wall, room.doors ?? [], room.windows ?? []).find(({ station, span, chord }) =>
    offset - size / 2 >= station && offset + size / 2 <= station + span
      && y - size / 2 >= chord.bottom && y + size / 2 <= chord.bottom + chord.height);
  const ring = closedRoomBoundary(room);
  if (!solid || !ring) return [];

  const side = wallInsideSide(wall, ring.map(([x, y]) => ({ x, y })));
  const center = wallPointAtDistance(wall, offset);
  const surface = solid.chord.thickness / 2;
  const rotation = center.tangent * 180 / Math.PI;
  function part(key: string, u: number, v: number, fromWall: number, width: number, height: number,
    depth: number, color: string, cornerRadiusMm: number) {
    const reach = side * (surface + fromWall);
    return { key: `Service-${point.id}-${key}`, x: center.x + u * dx - reach * dy - width / 2,
      z: center.y + u * dy + reach * dx - depth / 2,
      y: y + v, width, height, depth, color, rotation, cornerRadiusMm };
  }
  const plate = part('plate', 0, 0, 3, size, size, 8, '#ecebe6', 1.2);
  if (point.kind === 'switch') return [plate, part('rocker', 0, 0, 8, 37, 53, 3, '#d5d3cd', .6)];
  if (point.kind === 'data') return [plate, part('port', 0, 0, 7.2, 16, 13, 1, '#373633', .2)];
  return [plate, part('earth', 0, 12, 7.2, 4, 7, 1, '#373633', .2),
    part('left', -10, -6, 7.2, 4, 7, 1, '#373633', .2),
    part('right', 10, -6, 7.2, 4, 7, 1, '#373633', .2)];
}

export function roomServicePointPlates(room: Room) {
  return (room.servicePoints ?? []).flatMap(point => {
    const wall = room.walls.find(wall => wall.id === point.wallId);
    return wall ? servicePointPlate(room, wall, point) : [];
  });
}
