import { describe, expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { placeCornerCabinetInRoom } from './placeCornerCabinet';

const lRoom: Space = {
  id: 'l1',
  name: 'L kitchen',
  walls: [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, thickness: 100, height: 2700 },
    { id: 'w2', start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 100, height: 2700 },
  ],
  modules: [],
  doors: [],
  windows: [],
};

describe('placeCornerCabinetInRoom (rev 15 P2.11)', () => {
  it('places blind corner at L-shape intersection', () => {
    const mod = placeCornerCabinetInRoom(lRoom, 'blind', undefined);
    expect(mod).not.toBeNull();
    expect(mod!.width).toBe(900);
    expect(mod!.catalogItemId).toContain('kcorn-base-blind');
  });

  it('returns null without L-shape walls', () => {
    const box: Space = {
      ...lRoom,
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
    };
    expect(placeCornerCabinetInRoom(box, 'L', undefined)).toBeNull();
  });
});
