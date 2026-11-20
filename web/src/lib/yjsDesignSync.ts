import * as Y from 'yjs';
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

export function roomsFromDoc(doc: Y.Doc): Space[] {
  const out: Space[] = [];
  getRoomsMap(doc).forEach((raw) => {
    const room = parseRoom(raw);
    if (room) out.push(room);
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
