import * as Y from 'yjs';
import { applyRoomEntityMaps, DELETED_ROOM_MAP, ROOM_FLOOR_MAP, roomEntityCollections, entityEditFields } from '@lamna/types';
import type { Building, Floor, Space } from '@lamna/types';

export const YJS_ROOMS_MAP = 'rooms';
export const YJS_FLOORS_MAP = 'floors';
export const YJS_BUILDINGS_MAP = 'buildings';
export const YJS_LOCAL_ORIGIN = 'lamna-local';

/** Floor LWW payload — rooms stay on the rooms map / REST SoT. */
export type FloorCollab = Omit<Floor, 'rooms'>;
/** Building LWW payload — nested floors stay local; name/origin/rotation sync. */
export type BuildingCollab = Omit<Building, 'floors'>;

export function getRoomsMap(doc: Y.Doc): Y.Map<string> {
  return doc.getMap<string>(YJS_ROOMS_MAP);
}

export function getFloorsMap(doc: Y.Doc): Y.Map<string> {
  return doc.getMap<string>(YJS_FLOORS_MAP);
}

export function getBuildingsMap(doc: Y.Doc): Y.Map<string> {
  return doc.getMap<string>(YJS_BUILDINGS_MAP);
}

export function serializeRoom(room: Space): string {
  return JSON.stringify(room);
}

export function floorToCollab(floor: Floor): FloorCollab {
  const { rooms: _rooms, ...rest } = floor;
  return rest;
}

export function buildingToCollab(building: Building): BuildingCollab {
  const { floors: _floors, ...rest } = building;
  return rest;
}

export function parseRoom(raw: unknown): Space | null {
  if (typeof raw !== 'string') return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object' || typeof (v as Space).id !== 'string') return null;
    return v as Space;
  } catch {
    return null;
  }
}

export function parseFloor(raw: unknown): FloorCollab | null {
  if (typeof raw !== 'string') return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object') return null;
    const f = v as Partial<FloorCollab>;
    if (typeof f.id !== 'string' || typeof f.name !== 'string') return null;
    if (typeof f.elevation !== 'number' || typeof f.height !== 'number') return null;
    return f as FloorCollab;
  } catch {
    return null;
  }
}

export function parseBuilding(raw: unknown): BuildingCollab | null {
  if (typeof raw !== 'string') return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object') return null;
    const b = v as Partial<BuildingCollab>;
    if (typeof b.id !== 'string' || typeof b.name !== 'string') return null;
    return b as BuildingCollab;
  } catch {
    return null;
  }
}

function publishJson(
  doc: Y.Doc,
  map: Y.Map<string>,
  id: string,
  json: string,
  origin: unknown
): boolean {
  if (map.get(id) === json) return false;
  doc.transact(() => {
    map.set(id, json);
  }, origin);
  return true;
}

/** LWW per room id. No-op when JSON already matches (stops echo loops). */
export function publishRoom(doc: Y.Doc, room: Space, origin: unknown = YJS_LOCAL_ORIGIN): boolean {
  return publishJson(doc, getRoomsMap(doc), room.id, serializeRoom(room), origin);
}

export function publishRooms(doc: Y.Doc, rooms: Space[], origin: unknown = YJS_LOCAL_ORIGIN): number {
  let n = 0;
  doc.transact(() => {
    const map = getRoomsMap(doc);
    for (const room of rooms) {
      const json = serializeRoom(room);
      if (map.get(room.id) === json) continue;
      map.set(room.id, json);
      n += 1;
    }
  }, origin);
  return n;
}

export function publishFloor(doc: Y.Doc, floor: Floor, origin: unknown = YJS_LOCAL_ORIGIN): boolean {
  return publishJson(doc, getFloorsMap(doc), floor.id, JSON.stringify(floorToCollab(floor)), origin);
}

export function publishFloors(doc: Y.Doc, floors: Floor[], origin: unknown = YJS_LOCAL_ORIGIN): number {
  let n = 0;
  doc.transact(() => {
    const map = getFloorsMap(doc);
    for (const floor of floors) {
      const json = JSON.stringify(floorToCollab(floor));
      if (map.get(floor.id) === json) continue;
      map.set(floor.id, json);
      n += 1;
    }
  }, origin);
  return n;
}

export function publishBuilding(
  doc: Y.Doc,
  building: Building,
  origin: unknown = YJS_LOCAL_ORIGIN
): boolean {
  return publishJson(doc, getBuildingsMap(doc), building.id, JSON.stringify(buildingToCollab(building)), origin);
}

export function publishBuildings(
  doc: Y.Doc,
  buildings: Building[],
  origin: unknown = YJS_LOCAL_ORIGIN
): number {
  let n = 0;
  doc.transact(() => {
    const map = getBuildingsMap(doc);
    for (const building of buildings) {
      const json = JSON.stringify(buildingToCollab(building));
      if (map.get(building.id) === json) continue;
      map.set(building.id, json);
      n += 1;
    }
  }, origin);
  return n;
}

function publishEntities<T extends { id: string }>(
  doc: Y.Doc, roomId: string, entities: T[], previous: T[],
  recordsName: (roomId: string) => string, fieldsName: (roomId: string, id: string) => string,
  splitFields: boolean | 'decor',
) {
  if (entities === previous) return;
  const records = doc.getMap<T | null>(recordsName(roomId));
  const old = new Map(previous.map(entity => [entity.id, entity]));
  for (const entity of entities) {
    const before = old.get(entity.id);
    if (!before) {
      const name = fieldsName(roomId, entity.id);
      if (doc.share.has(name)) doc.getMap(name).clear();
      records.set(entity.id, JSON.parse(JSON.stringify(entity)));
    } else if (entity !== before) {
      const fields = doc.getMap(fieldsName(roomId, entity.id));
      const prior = entityEditFields(before, splitFields);
      const next = entityEditFields(entity, splitFields);
      for (const field of new Set([...Object.keys(prior), ...Object.keys(next)])) {
        if (next[field] === prior[field]) continue;
        const encoded = JSON.stringify(next[field]);
        if (encoded !== JSON.stringify(prior[field])) {
          fields.set(field, encoded === undefined ? [] : [JSON.parse(encoded)]);
        }
      }
    }
    old.delete(entity.id);
  }
  for (const id of old.keys()) records.set(id, null);
}

function roomStructure(room: Space) {
  const structure: Record<string, unknown> = { ...room };
  for (const [key] of roomEntityCollections) structure[key] = room[key]?.map(entity => entity.id);
  return JSON.stringify(structure);
}

export function publishRoomEdits(doc: Y.Doc, rooms: Space[], previous: Space[], sameFloor = true, floorId?: string) {
  const prior = new Map(previous.map(room => [room.id, room]));
  doc.transact(() => {
    const deleted = doc.getMap<boolean>(DELETED_ROOM_MAP);
    const owners = doc.getMap<string>(ROOM_FLOOR_MAP);
    for (const room of rooms) {
      if (floorId && owners.get(room.id) !== floorId) owners.set(room.id, floorId);
      if (!sameFloor && getRoomsMap(doc).has(room.id)) continue;
      const before = prior.get(room.id);
      prior.delete(room.id);
      if (sameFloor && !before && deleted.has(room.id)) deleted.delete(room.id);
      if (room === before) continue;
      for (const [key, recordsName, fieldsName] of roomEntityCollections) {
        publishEntities<{ id: string }>(doc, room.id, room[key] ?? [], before?.[key] ?? [], recordsName, fieldsName, key === 'decor' ? 'decor' : key === 'worktops');
      }
      if (!before || !getRoomsMap(doc).has(room.id) || roomStructure(room) !== roomStructure(before)) {
        publishRoom(doc, room);
      }
    }
    if (sameFloor) for (const id of prior.keys()) deleted.set(id, true);
  }, YJS_LOCAL_ORIGIN);
}

export function roomsFromDoc(doc: Y.Doc): Space[] {
  const out: Space[] = [];
  const deleted = doc.getMap<boolean>(DELETED_ROOM_MAP);
  getRoomsMap(doc).forEach((raw, id) => {
    if (deleted.has(id)) return;
    const room = parseRoom(raw);
    if (room) {
      room.modules ??= [];
      applyRoomEntityMaps(room, room.id,
        name => doc.getMap<{ id: string } | null>(name),
        name => doc.share.has(name) ? doc.getMap(name) : undefined);
      out.push(room);
    }
  });
  return out;
}

export function floorsFromDoc(doc: Y.Doc): FloorCollab[] {
  const out: FloorCollab[] = [];
  getFloorsMap(doc).forEach((raw) => {
    const floor = parseFloor(raw);
    if (floor) out.push(floor);
  });
  return out;
}

export function buildingsFromDoc(doc: Y.Doc): BuildingCollab[] {
  const out: BuildingCollab[] = [];
  getBuildingsMap(doc).forEach((raw) => {
    const building = parseBuilding(raw);
    if (building) out.push(building);
  });
  return out;
}
