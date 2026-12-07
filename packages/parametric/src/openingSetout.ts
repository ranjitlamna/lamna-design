import type { Door, Point2D, Space, Wall, WindowOpening } from '@lamna/types';
import { isArcWall, wallLength, wallPointAtDistance } from './arcs.js';
import { doorTypeKey, openingTypeLabel, windowTypeKey } from './openingTypes.js';

/** Give newly created doors a presentation lever while preserving an explicit choice. */
export function withDefaultDoorLever(door: Door): Door {
  return door.leverFinish === undefined ? { ...door, leverFinish: 'brushed-steel' } : door;
}

export type OpeningKind = 'door' | 'window';
export type WallSetout = { start: number; end: number; datum: 'Inside faces' | 'Wall axis' | 'Arc length' };
const EPS = 1e-6;
const joined = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** Axial offset to the intersection of the two left faces while traversing a joint. */
function leftFaceOffset(ux: number, uy: number, thickness: number, a: Point2D, b: Point2D, returnThickness: number) {
  const size = Math.hypot(b.x - a.x, b.y - a.y);
  const vx = (b.x - a.x) / size, vy = (b.y - a.y) / size;
  const den = cross(ux, uy, vx, vy);
  if (Math.abs(den) < EPS) return NaN;
  return cross((uy * thickness - vy * returnThickness) / 2, (vx * returnThickness - ux * thickness) / 2, vx, vy) / den;
}

/** Faces of a solid wall span or a window. Only complete wall endpoints are mitred. */
export function wallPlanBand(wall: Wall, walls: Wall[], from = 0, to = wallLength(wall), thickness = wall.thickness,
  negativeFace = -1, positiveFace = 1): Point2D[] {
  const length = wallLength(wall);
  if (to <= from || length <= EPS) return [];
  const curved = isArcWall(wall);
  const ux = (wall.end.x - wall.start.x) / length, uy = (wall.end.y - wall.start.y) / length;
  const endOffset = (atStart: boolean) => {
    const joint = atStart ? wall.start : wall.end;
    const adjacent = walls.filter(w => w.id !== wall.id && (joined(w.start, joint) || joined(w.end, joint)));
    if (curved || adjacent.length !== 1 || isArcWall(adjacent[0]!)) return 0;
    const neighbour = adjacent[0]!;
    const other = joined(neighbour.start, joint) ? neighbour.end : neighbour.start;
    const offset = leftFaceOffset(ux, uy, thickness, atStart ? other : joint, atStart ? joint : other, neighbour.thickness);
    return Number.isFinite(offset) ? offset : 0;
  };
  const startOffset = from === 0 ? endOffset(true) : 0;
  const finishOffset = to === length ? endOffset(false) : 0;
  const count = curved ? Math.max(2, Math.ceil((to - from) / 100)) : 1;
  const edge = (side: number) => Array.from({ length: count + 1 }, (_, i) => {
    const station = from + (to - from) * i / count;
    const p = wallPointAtDistance(wall, station);
    const miter = i === 0 ? startOffset : i === count ? finishOffset : 0;
    const tx = curved ? Math.cos(p.tangent) : ux, ty = curved ? Math.sin(p.tangent) : uy;
    return { x: p.x + side * (miter * tx - ty * thickness / 2), y: p.y + side * (miter * ty + tx * thickness / 2) };
  });
  return [...edge(positiveFace), ...edge(negativeFace).reverse()];
}

/** Stations of the two mitred inside corners along the host's start-to-end axis. */
export function wallSetout(wall: Wall, walls: Wall[]): WallSetout {
  const length = wallLength(wall);
  const axis: WallSetout = { start: 0, end: length, datum: isArcWall(wall) ? 'Arc length' : 'Wall axis' };
  if (length < EPS || isArcWall(wall)) return axis;
  const ring = [{ wall, a: wall.start, b: wall.end }];
  const used = new Set([wall.id]);
  let edge = ring[0]!;
  while (!joined(edge.b, wall.start)) {
    const adjacent = walls.filter(w => w.id !== edge.wall.id && (joined(w.start, edge.b) || joined(w.end, edge.b)));
    const next = adjacent[0];
    if (adjacent.length !== 1 || !next || used.has(next.id) || isArcWall(next)) return axis;
    used.add(next.id);
    edge = joined(next.start, edge.b) ? { wall: next, a: next.start, b: next.end } : { wall: next, a: next.end, b: next.start };
    ring.push(edge);
  }
  if (ring.length < 3 || walls.filter(w => joined(w.start, wall.start) || joined(w.end, wall.start)).length !== 2) return axis;
  const area = ring.reduce((sum, e) => sum + cross(e.a.x - wall.start.x, e.a.y - wall.start.y, e.b.x - wall.start.x, e.b.y - wall.start.y), 0);
  if (Math.abs(area) < EPS) return axis;
  const sign = Math.sign(area), ux = (wall.end.x - wall.start.x) / length, uy = (wall.end.y - wall.start.y) / length;
  const offset = (e: typeof edge) => sign * leftFaceOffset(ux, uy, wall.thickness, e.a, e.b, e.wall.thickness);
  const start = offset(ring[ring.length - 1]!), end = length + offset(ring[1]!);
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end, datum: 'Inside faces' } : axis;
}

export function openingPlacementError(room: Space, opening: Door | WindowOpening, kind: OpeningKind, span?: WallSetout): string | undefined {
  const wall = room.walls.find(w => w.id === opening.wallId);
  if (!wall) return 'The host wall is missing.';
  const { position, width, height } = opening;
  const base = kind === 'window' ? (opening as WindowOpening).sillHeight ?? 900 : 0;
  const length = wallLength(wall);
  if (![position, width, height, base].every(Number.isFinite) || width <= 0 || height <= 0) return 'Enter a positive opening size.';
  if (position < -EPS || position + width > length + EPS) return 'The opening extends beyond its host wall.';
  if (span?.datum === 'Inside faces' && (position < span.start - EPS || position + width > span.end + EPS))
    return 'The opening extends past an inside return face.';
  if (base < (wall.partialHeight?.bottom ?? 0) - EPS || base + height > (wall.partialHeight?.top ?? wall.height) + EPS)
    return 'The opening extends beyond the wall height.';
  const intersects = (other: Door | WindowOpening, otherBase: number) => other.wallId === wall.id
    && position < other.position + other.width - EPS && other.position < position + width - EPS
    && base < otherBase + other.height - EPS && otherBase < base + height - EPS;
  const door = room.doors?.find(d => !(kind === 'door' && d.id === opening.id) && intersects(d, 0));
  if (door) return 'The opening overlaps door ' + door.id + '.';
  const win = room.windows?.find(w => !(kind === 'window' && w.id === opening.id) && intersects(w, w.sillHeight ?? 900));
  if (win) return 'The opening overlaps window ' + win.id + '.';
  return undefined;
}

/** Fit the full saved width to the selected measurement span, preserving height and sill. */
export function windowPositionWithinWall(room: Space, window: WindowOpening, span: WallSetout): number | undefined {
  const latestStart = span.end - window.width;
  if (latestStart < span.start - EPS) return;
  const position = Math.max(span.start, Math.min(latestStart, window.position));
  if (Math.abs(position - window.position) <= EPS) return;
  if (!openingPlacementError(room, { ...window, position }, 'window', span)) return position;
}

export function openingTag(kind: OpeningKind, index: number, reserved?: number) {
  return (kind === 'door' ? 'Door ' : 'Window ') + (reserved ?? index + 1);
}

export function wallOpeningLevels(room: Space, wall: Wall) {
  const openings = [
    ...(room.doors ?? []).map((o, i) => ({ o, tag: openingTag('door', i, room.drawingDoorNumbers?.[o.id]), sill: 0,
      type: openingTypeLabel(room, doorTypeKey(o, wall)) })),
    ...(room.windows ?? []).map((o, i) => ({ o, tag: openingTag('window', i, room.drawingWindowNumbers?.[o.id]), sill: o.sillHeight ?? 900,
      type: openingTypeLabel(room, windowTypeKey(o, wall)) })),
  ];
  return openings.filter(({ o }) => o.wallId === wall.id && !o.hidden)
    .sort((a, b) => a.o.position - b.o.position)
    .map(row => ({ ...row, head: row.sill + row.o.height }));
}

export function firstDrawingOpeningIssue(rooms: Space[]): string | undefined {
  for (const room of rooms) {
    for (const kind of ['door', 'window'] as const) {
      const openings = kind === 'door' ? room.doors : room.windows;
      for (const [index, opening] of (openings ?? []).entries()) {
        if (opening.hidden) continue;
        const issue = openingPlacementError(room, opening, kind);
        const register = kind === 'door' ? room.drawingDoorNumbers : room.drawingWindowNumbers;
        if (issue) return `${room.name} • ${openingTag(kind, index, register?.[opening.id])} (${opening.id}): ${issue}`;
      }
    }
  }
}

export function wallLetter(index: number) {
  return index < 26 ? String.fromCharCode(65 + index) : 'W' + (index + 1);
}

export function drawingWallIndices(walls: Wall[]): Map<string, number> {
  const indices = new Map<string, number>();
  const used = new Set<number>();
  for (const wall of walls) {
    const n = wall.drawingWallIndex;
    if (n !== undefined && !used.has(n)) { indices.set(wall.id, n); used.add(n); }
  }
  let next = used.size ? Math.max(...used) + 1 : 0;
  for (const wall of walls) if (!indices.has(wall.id)) indices.set(wall.id, next++);
  return indices;
}

export const setoutMm = (mm: number) => Number(mm.toFixed(3));
