import { designFromRooms, baseModule, rectRoom } from './helpers';

const living = rectRoom({
  id: 'living',
  name: 'Living',
  category: 'living',
  originX: 0,
  originY: 0,
  width: 4200,
  depth: 3800,
  modules: [baseModule('tv-unit', 800, 600, { type: 'wall', height: 400, depth: 400 })],
});

const bedroom = rectRoom({
  id: 'bedroom',
  name: 'Bedroom',
  category: 'bedroom',
  originX: 4500,
  originY: 0,
  width: 3600,
  depth: 3800,
  modules: [
    {
      id: 'wardrobe-1bhk',
      type: 'wardrobe',
      x: 400,
      y: 400,
      width: 1800,
      height: 2200,
      depth: 600,
      thick: 18,
      shelves: 3,
      drawers: 2,
      material: 'mdf-18',
    },
  ],
});

const kitchen = rectRoom({
  id: 'kitchen-1bhk',
  name: 'Kitchen',
  category: 'kitchen',
  originX: 0,
  originY: 4200,
  width: 3800,
  depth: 2800,
  modules: [
    baseModule('k1', 300, 300),
    baseModule('k2', 920, 300),
    baseModule('k3', 1540, 300),
  ],
});

export const APARTMENT_1BHK_STATE = designFromRooms('1 BHK apartment', [living, bedroom, kitchen]);
