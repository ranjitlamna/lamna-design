import * as Y from 'yjs';
import { CAMERA_BOOKMARK_MAP, CAMERA_ORDER_MAP, CameraBookmarkSchema, mergeCameraBookmarks, STOCK_SELECTION_MAP, applyStockSelectionChanges, ProjectSheetSchema } from '@lamna/types';
import { applyRoomEntityMaps, DELETED_ROOM_MAP, ROOM_FLOOR_MAP, withoutDeletedRooms } from '@lamna/types';

const ROOMS = 'rooms';
const FLOORS = 'floors';
const BUILDINGS = 'buildings';

/** JSON objects stored in the collab Y.Maps (`rooms` / `floors` / `buildings`). */
export function readYMapRecords(doc: Y.Doc, name: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  doc.getMap<string>(name).forEach((raw) => {
    if (typeof raw !== 'string') return;
    try {
      const v = JSON.parse(raw) as unknown;
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { id?: unknown }).id === 'string') {
        out.push(v as Record<string, unknown>);
      }
    } catch {
      /* ignore a corrupt map entry */
    }
  });
  return out;
}

function mergeRecords(existing: unknown, incoming: Record<string, unknown>[], keep: string[]): Record<string, unknown>[] {
  const list = Array.isArray(existing) ? existing : [];
  const byId = new Map<string, Record<string, unknown>>();
  const order: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string') continue;
    byId.set(id, item as Record<string, unknown>);
    order.push(id);
  }
  for (const inc of incoming) {
    const id = inc.id as string;
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, inc);
      order.push(id);
      continue;
    }
    const next: Record<string, unknown> = { ...prev, ...inc };
    for (const key of keep) {
      if (key in prev) next[key] = prev[key];
    }
    byId.set(id, next);
  }
  return order.map((id) => byId.get(id)!);
}

/**
 * Fold live Y.Maps into a JSON DesignState.
 * Rooms replace by id. Floor/building collab payloads omit nested children, so those arrays stay.
 * Returns null when `state` is not an object. `changed` is false when the maps are empty or identical.
 */
export function mergeCollabMapsIntoState(
  state: unknown,
  doc: Y.Doc
): { next: Record<string, unknown>; changed: boolean } | null {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  const base = state as Record<string, unknown>;
  const deleted = new Set(doc.getMap(DELETED_ROOM_MAP).keys());
  const rooms = readYMapRecords(doc, ROOMS).filter(room => !deleted.has(room.id as string));
  for (const room of rooms) {
    applyRoomEntityMaps(room, room.id as string,
      name => doc.getMap<{ id: string } | null>(name),
      name => doc.share.has(name) ? doc.getMap(name) : undefined);
  }
  const floors = readYMapRecords(doc, FLOORS);
  const buildings = readYMapRecords(doc, BUILDINGS);
  const stock = doc.getMap(STOCK_SELECTION_MAP);
  const cameras = doc.getMap(CAMERA_BOOKMARK_MAP);
  const cameraOrder = doc.getMap(CAMERA_ORDER_MAP);
  if (!cameras.size && !cameraOrder.size && !stock.size && !deleted.size && rooms.length === 0 && floors.length === 0 && buildings.length === 0) {
    return { next: base, changed: false };
  }
  const next: Record<string, unknown> = { ...base };
  if (cameras.size || cameraOrder.size) {
    const saved = CameraBookmarkSchema.array().safeParse(base.cameraBookmarks ?? []);
    if (saved.success) next.cameraBookmarks = mergeCameraBookmarks(saved.data, cameras, cameraOrder);
  }
  if (stock.size) {
    const saved = ProjectSheetSchema.array().safeParse(base.stockSelections ?? []);
    if (saved.success) next.stockSelections = applyStockSelectionChanges(saved.data, stock);
  }
  if (floors.length) next.floors = mergeRecords(base.floors, floors, ['rooms']);
  if (rooms.length && Array.isArray(next.floors) && next.floors.length) {
    const active = next.activeFloorId ?? next.floors[0].id;
    const owners = new Map<string, string>();
    for (const floor of next.floors) {
      for (const room of floor.rooms ?? []) owners.set(room.id, floor.id);
    }
    doc.getMap<string>(ROOM_FLOOR_MAP).forEach((floorId, id) => owners.set(id, floorId));
    const assignedTo = (id: string) => owners.get(id) ?? active;
    const top = Array.isArray(base.rooms) ? base.rooms.filter(room => assignedTo(room.id) === active) : [];
    next.rooms = mergeRecords(top, rooms.filter(room => assignedTo(room.id as string) === active), []);
    next.floors = next.floors.map(floor => ({
      ...floor,
      rooms: floor.id === active ? next.rooms : mergeRecords(floor.rooms, rooms.filter(room => assignedTo(room.id as string) === floor.id), []),
    }));
  } else if (rooms.length) next.rooms = mergeRecords(base.rooms, rooms, []);
  if (buildings.length) next.buildings = mergeRecords(base.buildings, buildings, ['floors']);
  const cleaned = withoutDeletedRooms(next, deleted);
  return { next: cleaned, changed: JSON.stringify(cleaned) !== JSON.stringify(base) };
}

function seedMap(doc: Y.Doc, name: string, items: unknown, encode: (item: Record<string, unknown>) => string) {
  if (!Array.isArray(items) || items.length === 0) return;
  const map = doc.getMap<string>(name);
  if (map.size > 0) return;
  doc.transact(() => {
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const id = (item as { id?: unknown }).id;
      if (typeof id !== 'string') continue;
      map.set(id, encode(item as Record<string, unknown>));
    }
  });
}

/** Cold server start: fill an empty Y.Doc from the JSON DesignVersion so peers do not hydrate a blank room. */
export function seedYDocFromDesignState(doc: Y.Doc, raw: string): void {
  if (!raw || raw.startsWith('yjs:')) return;
  let state: unknown;
  try {
    state = JSON.parse(raw);
  } catch {
    return;
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) return;
  const obj = state as Record<string, unknown>;
  const floors = Array.isArray(obj.floors) ? obj.floors : [];
  const active = obj.activeFloorId ?? floors[0]?.id;
  const floorRooms = floors.flatMap(floor => {
    const rooms = floor.id === active && Array.isArray(obj.rooms) && obj.rooms.length ? obj.rooms : floor.rooms;
    return Array.isArray(rooms) ? rooms : [];
  });
  if (!doc.getMap(ROOMS).size) {
    const owners = doc.getMap<string>(ROOM_FLOOR_MAP);
    for (const floor of floors) {
      for (const room of floor.rooms ?? []) owners.set(room.id, floor.id);
    }
    if (typeof active === 'string' && Array.isArray(obj.rooms)) {
      for (const room of obj.rooms) owners.set(room.id, active);
    }
    seedMap(doc, ROOMS, floorRooms.length ? floorRooms : obj.rooms, room => JSON.stringify(room));
  }
  seedMap(doc, FLOORS, obj.floors, (floor) => {
    const { rooms: _rooms, ...rest } = floor;
    return JSON.stringify(rest);
  });
  seedMap(doc, BUILDINGS, obj.buildings, (building) => {
    const { floors: _floors, ...rest } = building;
    return JSON.stringify(rest);
  });
}
