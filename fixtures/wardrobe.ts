import { designFromRooms, rectRoom } from './helpers';

export const WARDROBE_ROOM_STATE = designFromRooms('Wardrobe room', [
  rectRoom({
    id: 'wardrobe-room',
    name: 'Bedroom wardrobe',
    category: 'bedroom',
    originX: 0,
    originY: 0,
    width: 3600,
    depth: 3200,
    modules: [
      {
        id: 'wardrobe-sliding-1',
        type: 'wardrobe',
        x: 400,
        y: 400,
        width: 2400,
        height: 2400,
        depth: 600,
        thick: 18,
        shelves: 4,
        drawers: 0,
        material: 'mdf-18',
      },
    ],
  }),
]);
