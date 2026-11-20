export { EMPTY_ROOM_STATE } from './empty-room';
export { APARTMENT_1BHK_STATE } from './apartment-1bhk';
export { APARTMENT_2BHK_STATE } from './apartment-2bhk';
export { MODULAR_KITCHEN_STATE } from './modular-kitchen';
export { WARDROBE_ROOM_STATE } from './wardrobe';
export { LIVING_ROOM_COMPLEX_STATE } from './living-room-complex';
export { asFloorsLayout, baseModule, designFromRooms, rectRoom } from './helpers';

import { EMPTY_ROOM_STATE } from './empty-room';
import { APARTMENT_1BHK_STATE } from './apartment-1bhk';
import { APARTMENT_2BHK_STATE } from './apartment-2bhk';
import { MODULAR_KITCHEN_STATE } from './modular-kitchen';
import { WARDROBE_ROOM_STATE } from './wardrobe';
import { LIVING_ROOM_COMPLEX_STATE } from './living-room-complex';
import type { DesignState } from '@lamna/types';

export const FIXTURE_CATALOG: Record<string, DesignState> = {
  'empty-room': EMPTY_ROOM_STATE,
  'apartment-1bhk': APARTMENT_1BHK_STATE,
  'apartment-2bhk': APARTMENT_2BHK_STATE,
  'modular-kitchen': MODULAR_KITCHEN_STATE,
  wardrobe: WARDROBE_ROOM_STATE,
  'living-room-complex': LIVING_ROOM_COMPLEX_STATE,
};
