import type { DesignState, Module, Room, Wall } from '@lamna/types';
import { DEFAULT_LAYERS } from '@lamna/types';

export function rectRoom(opts: {
  id: string;
  name: string;
  category?: string;
  originX: number;
  originY: number;
  width: number;
  depth: number;
  wallHeight?: number;
  wallThickness?: number;
  modules?: Module[];
  doors?: Room['doors'];
  windows?: Room['windows'];
}): Room {
  const h = opts.wallHeight ?? 2700;
  const t = opts.wallThickness ?? 120;
  const x0 = opts.originX;
  const y0 = opts.originY;
  const x1 = x0 + opts.width;
  const y1 = y0 + opts.depth;
  const walls: Wall[] = [
    { id: `${opts.id}-w-n`, start: { x: x0, y: y0 }, end: { x: x1, y: y0 }, height: h, thickness: t },
    { id: `${opts.id}-w-e`, start: { x: x1, y: y0 }, end: { x: x1, y: y1 }, height: h, thickness: t },
    { id: `${opts.id}-w-s`, start: { x: x1, y: y1 }, end: { x: x0, y: y1 }, height: h, thickness: t },
    { id: `${opts.id}-w-w`, start: { x: x0, y: y1 }, end: { x: x0, y: y0 }, height: h, thickness: t },
  ];
  return {
    id: opts.id,
    name: opts.name,
    category: opts.category,
    walls,
    modules: opts.modules ?? [],
    doors: opts.doors,
    windows: opts.windows,
  };
}

export function baseModule(
  id: string,
  x: number,
  y: number,
  overrides?: Partial<Module>
): Module {
  return {
    id,
    type: 'base',
    x,
    y,
    width: 600,
    height: 720,
    depth: 580,
    thick: 18,
    shelves: 1,
    drawers: 0,
    material: 'mdf-18',
    ...overrides,
  };
}

export function designFromRooms(name: string, rooms: Room[], extra?: Partial<DesignState>): DesignState {
  return {
    designName: name,
    layers: DEFAULT_LAYERS,
    rooms,
    ...extra,
  };
}

/** Twin fixture: same geometry under `floors[].rooms` (R-10 parity tests). */
export function asFloorsLayout(state: DesignState, floorId = 'ground'): DesignState {
  const rooms = state.rooms ?? [];
  return {
    ...state,
    rooms: [],
    floors: [
      {
        id: floorId,
        name: 'Ground floor',
        elevation: 0,
        height: 3000,
        rooms,
      },
    ],
  };
}
