import type { Wall } from '@lamna/types';
import type { WorldPoint } from './types';

/**
 * Project a point onto the line segment AB, return the projected point and
 * the parameter `t` in [0,1].
 */
export function projectOnSegment(p: WorldPoint, a: WorldPoint, b: WorldPoint): {
  point: WorldPoint;
  t: number;
  distance: number;
} {
  const ax = a.x;
  const ay = a.y;
  const bx = b.x;
  const by = b.y;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) {
    return { point: { x: ax, y: ay }, t: 0, distance: Math.hypot(p.x - ax, p.y - ay) };
  }
  let t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { point: { x, y }, t, distance: Math.hypot(p.x - x, p.y - y) };
}

/** Snap to the closest wall within `tolerance` mm. */
export function snapToWalls(
  p: WorldPoint,
  walls: Wall[],
  tolerance: number
): { wall: Wall; point: WorldPoint; t: number; offsetAlong: number } | null {
  let best: { wall: Wall; point: WorldPoint; t: number; offsetAlong: number; distance: number } | null = null;
  for (const w of walls) {
    const proj = projectOnSegment(p, w.start, w.end);
    if (proj.distance <= tolerance && (best === null || proj.distance < best.distance)) {
      const lenWall = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
      best = {
        wall: w,
        point: proj.point,
        t: proj.t,
        offsetAlong: proj.t * lenWall,
        distance: proj.distance,
      };
    }
  }
  if (!best) return null;
  return { wall: best.wall, point: best.point, t: best.t, offsetAlong: best.offsetAlong };
}

export function distance(a: WorldPoint, b: WorldPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function angleDeg(a: WorldPoint, b: WorldPoint): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

/** Unit direction and length for a wall segment. */
export function wallAxis(wall: Wall): { nx: number; ny: number; len: number } | null {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  return { nx: dx / len, ny: dy / len, len };
}

/** Clamp opening `position` (distance from wall start to opening start) on a wall. */
export function clampOpeningPosition(wallLength: number, openingWidth: number, position: number): number {
  const max = Math.max(0, wallLength - openingWidth);
  return Math.max(0, Math.min(max, position));
}

/** Opening start position from a world point projected onto the wall. */
export function openingPositionFromWorld(wall: Wall, openingWidth: number, world: WorldPoint): number {
  const axis = wallAxis(wall);
  if (!axis) return 0;
  const along = (world.x - wall.start.x) * axis.nx + (world.y - wall.start.y) * axis.ny;
  return clampOpeningPosition(axis.len, openingWidth, along - openingWidth / 2);
}

/** Slide an opening along its host wall by a world-space delta (mm). */
export function slideOpeningPosition(
  wall: Wall,
  openingWidth: number,
  startPosition: number,
  dx: number,
  dy: number
): number {
  const axis = wallAxis(wall);
  if (!axis) return startPosition;
  const along = dx * axis.nx + dy * axis.ny;
  return clampOpeningPosition(axis.len, openingWidth, startPosition + along);
}

/** World center of a wall-hosted opening (door/window). */
export function openingCenterOnWall(
  wall: Wall,
  opening: { position: number; width: number }
): WorldPoint | null {
  const axis = wallAxis(wall);
  if (!axis) return null;
  const dist = opening.position + opening.width / 2;
  return {
    x: wall.start.x + axis.nx * dist,
    y: wall.start.y + axis.ny * dist,
  };
}
