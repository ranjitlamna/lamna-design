import type { Room, Wall } from '@lamna/types';
import { designFromRooms, baseModule, rectRoom } from './helpers';

const northWall: Wall = {
  id: 'living-complex-w-n',
  start: { x: 0, y: 0 },
  end: { x: 6000, y: 0 },
  height: 2700,
  thickness: 120,
  shape: 'arc',
  arc: { bulge: 800 },
};

const living: Room = {
  ...rectRoom({
    id: 'living-complex',
    name: 'Living complex',
    category: 'living',
    originX: 0,
    originY: 0,
    width: 6000,
    depth: 5000,
  }),
  walls: [
    northWall,
    { id: 'living-complex-w-e', start: { x: 6000, y: 0 }, end: { x: 6000, y: 5000 }, height: 2700, thickness: 120 },
    { id: 'living-complex-w-s', start: { x: 6000, y: 5000 }, end: { x: 0, y: 5000 }, height: 2700, thickness: 120 },
    { id: 'living-complex-w-w', start: { x: 0, y: 5000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 120 },
  ],
  modules: [
    baseModule('lr-tv', 400, 1200, { type: 'wall', width: 2400, height: 500, depth: 400 }),
    baseModule('lr-storage', 3200, 1200, { type: 'base', width: 1800, height: 900 }),
    baseModule('lr-side', 400, 2800, { type: 'tall', width: 600, height: 2100, depth: 580 }),
    {
      id: 'lr-massing',
      type: 'massing',
      x: 2800,
      y: 3000,
      width: 2200,
      height: 800,
      depth: 900,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'massing',
    },
  ],
  doors: [
    {
      id: 'door-main',
      wallId: 'living-complex-w-s',
      position: 2400,
      width: 900,
      height: 2100,
      swingDirection: 'in',
    },
  ],
  windows: [
    {
      id: 'win-bay',
      wallId: northWall.id,
      position: 2200,
      width: 1200,
      height: 1200,
      sillHeight: 900,
    },
  ],
};

export const LIVING_ROOM_COMPLEX_STATE = designFromRooms('Complex living room', [living]);
