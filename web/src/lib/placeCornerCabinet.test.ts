import { describe, expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { listCornerPlacements, placeCornerCabinetInRoom } from './placeCornerCabinet';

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

  it.each([0, 30, 90])('finds the four usable inside faces when a room is rotated by %i degrees', degrees => {
    const angle = degrees * Math.PI / 180;
    const turn = ([x, y]: number[]) => ({ x: x! * Math.cos(angle) - y! * Math.sin(angle), y: x! * Math.sin(angle) + y! * Math.cos(angle) });
    const points = [[0,0], [4200,0], [4200,3000], [0,3000]].map(turn);
    const room = { ...lRoom, walls: points.map((start, i) => ({
      ...lRoom.walls[0]!, id: 'w' + i, start, end: points[(i+1)%4]!, thickness: i%2 ? 150 : 100,
    })) };
    const options = listCornerPlacements(room, 'L', undefined);
    expect(options).toHaveLength(4);
    const ne = placeCornerCabinetInRoom(room, 'L', undefined, options[0]!.id)!;
    const expected = turn([4125,50]);
    expect(ne.x).toBeCloseTo(expected.x, 6);
    expect(ne.y).toBeCloseTo(expected.y, 6);
    expect(ne.orientation).toBeCloseTo(90 + degrees, 6);
    expect(ne.backThickMm).toBe(6);
    expect(listCornerPlacements({ ...room, modules: [ne] }, 'L', undefined)).toHaveLength(3);
    expect(placeCornerCabinetInRoom({ ...room, modules: [ne] }, 'L', undefined, options[0]!.id)).toBeNull();
  });

  it('rejects a wall crossing, short wall and door obstruction', () => {
    const [a,b] = lRoom.walls;
    expect(placeCornerCabinetInRoom({ ...lRoom, walls: [a!, { ...b!, start: { x: 0, y: -600 } }] }, 'L', undefined)).toBeNull();
    expect(placeCornerCabinetInRoom({ ...lRoom, walls: [a!, { ...b!, end: { x: 0, y: 930 } }] }, 'L', undefined)).toBeNull();
    expect(placeCornerCabinetInRoom({ ...lRoom, doors: [{ id:'door', wallId:a!.id, height:2100, position:80, width:750 }] }, 'L', undefined)).toBeNull();
  });

  it('returns null without L-shape walls', () => {
    const box: Space = {
      ...lRoom,
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
    };
    expect(placeCornerCabinetInRoom(box, 'L', undefined)).toBeNull();
  });
});
