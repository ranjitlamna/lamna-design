import type { Point2D, Wall } from '@lamna/types';
import { sampleWall } from './arcs.js';
import { pointInPolygon } from './placementWarnings.js';

type Vertex = { point: Point2D; edges: Edge[] };
type Edge = { from: Vertex; to: Vertex; path: Point2D[]; angle: number; reverse: Edge; wall: Wall };
export const ROOM_WALL_JOIN_MM = 2;
const cross = (a: Point2D, b: Point2D) => a.x * b.y - a.y * b.x;
const delta = (a: Point2D, b: Point2D) => ({ x: a.x - b.x, y: a.y - b.y });
const near = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y) <= ROOM_WALL_JOIN_MM;

function containsAlong(a: Point2D, b: Point2D, ring: Point2D[]) {
  const direction = delta(b, a);
  const crossings = [0, 1];
  const within = (p: Point2D) => pointInPolygon(p, ring) || ring.some((start, i) => {
    const offset = delta(p, start);
    const v = delta(ring[(i + 1) % ring.length]!, start);
    const square = v.x*v.x + v.y*v.y;
    const t = square ? Math.min(1, Math.max(0, (offset.x*v.x + offset.y*v.y) / square)) : 0;
    return Math.hypot(offset.x - t*v.x, offset.y - t*v.y) <= ROOM_WALL_JOIN_MM;
  });
  if (!within(a) || !within(b)) return false;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, s = delta(ring[(i + 1) % ring.length]!, p);
    const denom = cross(direction, s);
    if (Math.abs(denom) < 1e-9) continue;
    const q = delta(p, a), t = cross(q, s) / denom, u = cross(q, direction) / denom;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) crossings.push(t);
  }
  crossings.sort((x, y) => x - y);
  return crossings.slice(1).every((end, i) => {
    const t = (end + crossings[i]!) / 2;
    return within({ x: a.x + t*direction.x, y: a.y + t*direction.y });
  });
}

/** Walk directed wall faces instead of requiring every wall to belong to the enclosure. */
export function enclosingRoomPerimeter(walls: Wall[]): Point2D[] | null {
  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  const paths = new Map<Wall, Point2D[]>();
  const vertex = (point: Point2D) => {
    const existing = vertices.find(v => near(v.point, point));
    if (existing) return existing;
    const created = { point, edges: [] };
    vertices.push(created);
    return created;
  };
  for (const wall of walls) {
    const from = vertex(wall.start), to = vertex(wall.end);
    if (from === to) continue;
    const path = wall.shape === 'arc' ? sampleWall(wall, 96) : [wall.start, wall.end];
    path[0] = from.point;
    path[path.length - 1] = to.point;
    const reversePath = [...path].reverse();
    const angle = (p: Point2D[]) => Math.atan2(p[1]!.y - p[0]!.y, p[1]!.x - p[0]!.x);
    const pair = { from, to, path, wall, angle: angle(path) };
    const back = { from: to, to: from, path: reversePath, wall, angle: angle(reversePath), reverse: pair as Edge };
    const edge: Edge = Object.assign(pair, { reverse: back });
    from.edges.push(edge);
    to.edges.push(back);
    edges.push(edge, back);
    paths.set(wall, path);
  }
  for (const v of vertices) v.edges.sort((a,b) => a.angle - b.angle);
  const visited = new Set<Edge>();
  let best: { ring: Point2D[]; walls: Set<Wall>; area: number } | undefined;
  for (const first of edges) {
    const walk: Edge[] = [];
    let e = first;
    while (!visited.has(e)) {
      visited.add(e);
      walk.push(e);
      const exits = e.to.edges;
      e = exits[(exits.indexOf(e.reverse) + exits.length - 1) % exits.length]!;
    }
    if (e !== first || walk.length < 3 || new Set(walk.map(side => side.from)).size !== walk.length) continue;
    const ring = walk.flatMap(side => side.path.slice(0,-1));
    const area = Math.abs(ring.reduce((sum, p, i) => sum + cross(p, ring[(i+1)%ring.length]!), 0)) / 2;
    if (area > 0 && (!best || area > best.area)) best = { ring, area, walls: new Set(walk.map(side => side.wall)) };
  }
  if (!best) return null;
  for (const [wall, path] of paths) {
    if (!best.walls.has(wall) && path.slice(1).some((p,i) => !containsAlong(path[i]!, p, best.ring))) return null;
  }
  return best.ring;
}
