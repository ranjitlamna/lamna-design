import type { Door, Point2D, Wall } from '@lamna/types';
import { sampleWall, wallPointAtDistance } from './arcs.js';

function insideBoundary(p: Point2D, walls: Wall[]): boolean {
  let inside = false;
  for (const wall of walls) {
    const path = sampleWall(wall);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside;
    }
  }
  return inside;
}

/** Plan-space leaf and operating sector. Handedness is measured along the host wall. */
export function doorSwingGeometry(door: Door, wall: Wall, roomWalls: Wall[]) {
  const a = wallPointAtDistance(wall, door.position);
  const b = wallPointAtDistance(wall, door.position + door.width);
  const right = door.swingDirection === 'right';
  const hinge = right ? b : a, closed = right ? a : b;
  const radius = Math.hypot(b.x - a.x, b.y - a.y);
  const along = Math.atan2(b.y - a.y, b.x - a.x);
  const mid = wallPointAtDistance(wall, door.position + door.width / 2);
  const near = Math.max(1, wall.thickness / 2 + 1);
  const inside = roomWalls.length >= 3 && !insideBoundary({ x: mid.x - Math.sin(along) * near, y: mid.y + Math.cos(along) * near }, roomWalls) ? -1 : 1;
  const turn = (right ? -1 : 1) * (door.swingDirection === 'out' ? -inside : inside);
  const start = Math.atan2(closed.y - hinge.y, closed.x - hinge.x);
  const arc = Array.from({ length: 25 }, (_, i) => {
    const angle = start + turn * Math.PI / 2 * i / 24;
    return { x: hinge.x + radius * Math.cos(angle), y: hinge.y + radius * Math.sin(angle) };
  });
  return { hinge, arc, tip: arc[arc.length - 1]!, sector: [hinge, ...arc] };
}
