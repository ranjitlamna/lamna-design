import type { Building, Floor, Point2D, Slab, Space } from '@lamna/types';

export const DEFAULT_CLONE_OFFSET_MM = 8000;
export const DEFAULT_SLAB_THICKNESS_MM = 150;
export const DEFAULT_SLAB_MATERIAL = 'concrete';

export const ROOM_CATEGORIES = [
  'living',
  'kitchen',
  'bath',
  'bedroom',
  'dining',
  'office',
  'utility',
  'outdoor',
  'circulation',
  'other',
] as const;

export type RoomCategory = (typeof ROOM_CATEGORIES)[number];

export function mergeFloorSlab(current: Slab | undefined, patch: Partial<Slab>): Slab {
  return {
    thickness: DEFAULT_SLAB_THICKNESS_MM,
    material: DEFAULT_SLAB_MATERIAL,
    ...current,
    ...patch,
  };
}

export function cloneBuilding(src: Building, nextId: (prefix: string) => string): Building {
  const id = nextId('bldg');
  const floors: Floor[] = src.floors.map((f) => ({
    ...cloneJson(f),
    id: nextId('floor'),
    rooms: f.rooms.map((r) => cloneRoom(r, nextId)),
  }));
  const origin: Point2D = {
    x: (src.origin?.x ?? 0) + DEFAULT_CLONE_OFFSET_MM,
    y: src.origin?.y ?? 0,
  };
  const name = src.name.endsWith(' copy') ? src.name : `${src.name} copy`;
  return {
    ...cloneJson(src),
    id,
    name,
    origin,
    rotationDeg: src.rotationDeg,
    floors,
  };
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function cloneRoom(room: Space, nextId: (prefix: string) => string): Space {
  const copy = cloneJson(room);
  copy.id = nextId('room');
  return copy;
}
