import { designFromRooms, rectRoom } from './helpers';

export const EMPTY_ROOM_STATE = designFromRooms('Empty room', [
  rectRoom({
    id: 'room-empty',
    name: 'Empty',
    category: 'other',
    originX: 0,
    originY: 0,
    width: 4000,
    depth: 4000,
  }),
]);
