import type { DesignState, Door, Space, Wall, WindowOpening } from '@lamna/types';
import { collectFloorRollouts } from './floorRollouts.js';
import { openingFrameDimensions, windowLevelsAndProjection } from './wallSolids.js';

export function doorTypeKey(d: Door, wall?: Wall) {
  const t = openingFrameDimensions(d, wall, false);
  return ['D', d.width, d.height, d.thickness ?? 40, d.swingDirection ?? 'in', t.frame, t.depth, t.header].join('|');
}

export function windowTypeKey(w: WindowOpening, wall?: Wall) {
  const t = openingFrameDimensions(w, wall, true);
  const l = windowLevelsAndProjection(w);
  return ['W', w.width, w.height, l.sill, l.projection, t.frame, t.depth, t.header].join('|');
}

export function openingTypeLabel(room: Space, key: string): string | undefined {
  const number = room.openingTypeNumbers?.[key];
  return number === undefined ? undefined : key[0] + '-' + String(number).padStart(2, '0');
}

function roomTypes(room: Space) {
  const hosts = new Map(room.walls.map(w => [w.id, w]));
  return [
    ...(room.doors ?? []).filter(d => !d.hidden).map(d => doorTypeKey(d, hosts.get(d.wallId))),
    ...(room.windows ?? []).filter(w => !w.hidden).map(w => windowTypeKey(w, hosts.get(w.wallId))),
  ];
}

function sameNumbers(a: Space['openingTypeNumbers'], b: Map<string, number>) {
  return Object.keys(a ?? {}).length === b.size && [...b].every(([key, n]) => a?.[key] === n);
}

/** Project-wide manufacturing types, including retired specifications. Each room carries
 * its active subset so a single-room sheet can use the same marks as the complete issue. */
export function recordOpeningTypeNumbers(state: DesignState, prior?: DesignState): DesignState {
  const numbers = new Map<string, number>();
  const used = { D: new Set<number>(), W: new Set<number>() };
  const last = { D: 0, W: 0 };
  function reserve(key: string, proposed?: number) {
    const series = key[0];
    if ((series !== 'D' && series !== 'W') || numbers.has(key)) return;
    const n = proposed && !used[series].has(proposed) ? proposed : last[series] + 1;
    numbers.set(key, n);
    used[series].add(n);
    last[series] = Math.max(last[series], n);
  }
  for (const source of [prior, state]) {
    if (!source) continue;
    for (const [key, n] of Object.entries(source.openingTypeNumbers ?? {})) reserve(key, n);
    const rooms = collectFloorRollouts(source).flatMap(floor => floor.rooms);
    for (const room of rooms) for (const [key, n] of Object.entries(room.openingTypeNumbers ?? {})) reserve(key, n);
    for (const room of rooms) for (const key of roomTypes(room)) reserve(key);
  }
  let changed = !sameNumbers(state.openingTypeNumbers, numbers);
  const apply = (room: Space) => {
    const active = new Map<string, number>();
    for (const key of roomTypes(room)) {
      const n = numbers.get(key);
      if (n !== undefined) active.set(key, n);
    }
    if (sameNumbers(room.openingTypeNumbers, active)) return room;
    changed = true;
    return { ...room, openingTypeNumbers: Object.fromEntries(active) };
  };
  const rooms = state.rooms.map(apply);
  const floors = state.floors?.map(f => ({ ...f, rooms: f.rooms.map(apply) }));
  const buildings = state.buildings?.map(b => ({ ...b, floors: b.floors.map(f => ({ ...f, rooms: f.rooms.map(apply) })) }));
  return changed ? { ...state, rooms, floors, buildings, openingTypeNumbers: Object.fromEntries(numbers) } : state;
}
