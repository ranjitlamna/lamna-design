import type { Wall } from '@lamna/types';
import { closestPointOnWall, wallLength, wallPointAtDistance } from '@lamna/parametric';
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

/** Snap to the closest wall within `tolerance` mm (true arc for curved walls). */
export function snapToWalls(
  p: WorldPoint,
  walls: Wall[],
  tolerance: number
): { wall: Wall; point: WorldPoint; t: number; offsetAlong: number; tangent: number } | null {
  let best: {
    wall: Wall;
    point: WorldPoint;
    t: number;
    offsetAlong: number;
    tangent: number;
    distance: number;
  } | null = null;
  for (const w of walls) {
    const hit = closestPointOnWall(w, p);
    if (hit.distance <= tolerance && (best === null || hit.distance < best.distance)) {
      const lenWall = wallLength(w);
      best = {
        wall: w,
        point: { x: hit.x, y: hit.y },
        t: lenWall > 0 ? hit.offsetAlong / lenWall : 0,
        offsetAlong: hit.offsetAlong,
        tangent: hit.tangent,
        distance: hit.distance,
      };
    }
  }
  if (!best) return null;
  return {
    wall: best.wall,
    point: best.point,
    t: best.t,
    offsetAlong: best.offsetAlong,
    tangent: best.tangent,
  };
}

export function distance(a: WorldPoint, b: WorldPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function angleDeg(a: WorldPoint, b: WorldPoint): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

/** Unit direction and length for a wall segment (chord). */
export function wallAxis(wall: Wall): { nx: number; ny: number; len: number } | null {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  return { nx: dx / len, ny: dy / len, len };
}

/** Clamp opening `position` (distance from wall start to opening start) on a wall. */
export function clampOpeningPosition(wallLengthMm: number, openingWidth: number, position: number): number {
  const max = Math.max(0, wallLengthMm - openingWidth);
  return Math.max(0, Math.min(max, position));
}

/** Opening start position from a world point projected onto the wall (arc-length). */
export function openingPositionFromWorld(wall: Wall, openingWidth: number, world: WorldPoint): number {
  const hit = closestPointOnWall(wall, world);
  return clampOpeningPosition(wallLength(wall), openingWidth, hit.offsetAlong - openingWidth / 2);
}

/** Slide an opening along its host wall by a world-space delta (mm). */
export function slideOpeningPosition(
  wall: Wall,
  openingWidth: number,
  startPosition: number,
  dx: number,
  dy: number
): number {
  const mid = wallPointAtDistance(wall, startPosition + openingWidth / 2);
  const hit = closestPointOnWall(wall, { x: mid.x + dx, y: mid.y + dy });
  return clampOpeningPosition(wallLength(wall), openingWidth, hit.offsetAlong - openingWidth / 2);
}

/** World center of a wall-hosted opening (door/window). */
export function openingCenterOnWall(
  wall: Wall,
  opening: { position: number; width: number }
): WorldPoint | null {
  const L = wallLength(wall);
  if (L < 1e-9) return null;
  const pt = wallPointAtDistance(wall, opening.position + opening.width / 2);
  return { x: pt.x, y: pt.y };
}
