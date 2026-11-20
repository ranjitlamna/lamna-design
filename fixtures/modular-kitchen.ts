import { designFromRooms, baseModule, rectRoom } from './helpers';

export const MODULAR_KITCHEN_STATE = designFromRooms('Modular kitchen', [
  rectRoom({
    id: 'kitchen',
    name: 'Kitchen',
    category: 'kitchen',
    originX: 0,
    originY: 0,
    width: 4200,
    depth: 3200,
    modules: [
      baseModule('k-base-1', 300, 300),
      baseModule('k-base-2', 920, 300),
      baseModule('k-sink', 1540, 300, { type: 'base', width: 900, shelves: 0 }),
      baseModule('k-wall-1', 300, 300, { type: 'wall', height: 720, depth: 350, y: 300 }),
      baseModule('k-corner', 2600, 300, { type: 'base', width: 900, depth: 900 }),
    ],
  }),
]);
