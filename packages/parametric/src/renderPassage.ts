import type { Door, Space, Wall } from '@lamna/types';
import { isArcWall } from './arcs.js';
import { closedRoomBoundary } from './layoutConflicts.js';
import { wallInsideSide } from './wallSolids.js';

type PassageRoom = Pick<Space, 'id' | 'name' | 'walls' | 'doors' | 'windows' | 'wallTreatments'>;

/** A render passage has one physical separator owned by the doorway's room. */
export interface RenderPassage {
  doorId: string;
  wallId: string;
  adjacentRoomId: string;
  adjacentRoomName: string;
  adjacentWallId: string;
  adjacentWallStart: Wall['start'];
  adjacentFrom: number;
  adjacentTo: number;
  ownerSide: number;
  adjacentSide: number;
  adjacentHasTreatment: boolean;
}

function straightWall(wall: Wall) {
  const { start, end } = wall;
  if (!start || !end) return;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (!wall.hidden && !isArcWall(wall) && length > 1) {
    return { length, ux: (end.x - start.x) / length, uy: (end.y - start.y) / length };
  }
}

function closedBoundary(room: PassageRoom) {
  if (room.walls.every(wall => wall.hidden || (wall.start && wall.end))) {
    return closedRoomBoundary(room);
  }
}

function sharedInterval(wall: Wall, adjacent: Wall) {
  const axis = straightWall(wall), adjacentAxis = straightWall(adjacent);
  if (!axis || !adjacentAxis) return;
  const dot = axis.ux * adjacentAxis.ux + axis.uy * adjacentAxis.uy;
  if (Math.abs(dot) < 1 - 1e-9) return;
  const dx = wall.start.x - adjacent.start.x, dy = wall.start.y - adjacent.start.y;
  if (Math.abs(dx * adjacentAxis.uy - dy * adjacentAxis.ux) > .01) return;
  const start = dx * adjacentAxis.ux + dy * adjacentAxis.uy;
  const end = start + axis.length * dot;
  const from = Math.max(0, Math.min(start, end)), to = Math.min(adjacentAxis.length, Math.max(start, end));
  if (to - from > .01) return { from, to, direction: Math.sign(dot) };
}

/** Resolve an interior opening only between opposite sides of the same wall plane. */
export function resolveRenderPassage(room: PassageRoom, door: Door, floorRooms: readonly PassageRoom[]): RenderPassage | undefined {
  const wall = room.walls.find(candidate => candidate.id === door.wallId);
  if (!wall || door.hidden) return;
  const axis = straightWall(wall);
  const perimeter = closedBoundary(room);
  if (!axis || !perimeter || door.position + door.width > axis.length || door.height >= wall.height) return;
  const side = wallInsideSide(wall, perimeter.map(([x, y]) => ({ x, y })));
  const matches: RenderPassage[] = [];
  for (const other of floorRooms) {
    if (other.id === room.id) continue;
    const otherPerimeter = closedBoundary(other);
    if (!otherPerimeter) continue;
    for (const adjacent of other.walls) {
      if (adjacent.height !== wall.height || adjacent.thickness !== wall.thickness) continue;
      const overlap = sharedInterval(wall, adjacent);
      // Retain neighboring geometry unless it covers the full wall owned by this room.
      if (!overlap || overlap.to - overlap.from < axis.length - .01) continue;
      const { from, to, direction } = overlap;
      const otherSide = wallInsideSide(adjacent, otherPerimeter.map(([x, y]) => ({ x, y })));
      if (side === otherSide * direction) continue;
      // Rendering a second shared separator twice would reintroduce coplanar faces.
      const otherSharedWall = room.walls.some(a => other.walls.some(b =>
        (a.id !== wall.id || b.id !== adjacent.id) && sharedInterval(a, b)));
      if (otherSharedWall) continue;
      const hasOpening = [...(other.doors ?? []), ...(other.windows ?? [])].some(opening =>
        !opening.hidden && opening.wallId === adjacent.id &&
        opening.position < to && opening.position + opening.width > from);
      if (hasOpening) continue;
      matches.push({ doorId: door.id, wallId: wall.id, adjacentRoomId: other.id, adjacentRoomName: other.name,
        adjacentWallId: adjacent.id, adjacentWallStart: adjacent.start, adjacentFrom: from, adjacentTo: to,
        ownerSide: side, adjacentSide: otherSide,
        adjacentHasTreatment: !!other.wallTreatments?.some(treatment => !treatment.hidden && treatment.wallId === adjacent.id) });
    }
  }
  if (matches.length === 1) return matches[0];
}
