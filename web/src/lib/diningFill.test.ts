import { expect, it } from 'vitest';
import type { DecorInstance, Space } from '@lamna/types';
import { diningFill } from './diningFill';

const corners = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4500 }, { x: 0, y: 4500 }];
const room: Space = {
  id: 'dining', name: 'Dining', modules: [],
  walls: corners.map((start, i) => ({
    id: 'wall-' + i, start, end: corners[(i + 1) % corners.length]!, height: 2700, thickness: 150,
  })),
};
const table: DecorInstance = {
  id: 'table', catalogItemId: 'built-in:decor:dining-draped',
  position: { x: 2500, y: 2250 }, orientation: 0, scale: 1, z: 0,
};
const camera = { target: [2.5, 2.25, 1], fovDeg: 60 } as const;

it('pins the source behind the near seating row on either side of the table', () => {
  const facingNorth = diningFill(room, table, { ...camera, target: [...camera.target], pos: [2.5, 4.2, 1.5] })!;
  const facingSouth = diningFill(room, table, { ...camera, target: [...camera.target], pos: [2.5, .3, 1.5] })!;
  expect(facingNorth.roomPosition!.y).toBeGreaterThan(facingNorth.roomTarget!.y);
  expect(facingSouth.roomPosition!.y).toBeLessThan(facingSouth.roomTarget!.y);
  expect(facingNorth.roomPosition!.y + facingSouth.roomPosition!.y).toBe(4500);
  const rotated = diningFill(room, { ...table, orientation: 90 },
    { ...camera, target: [...camera.target], pos: [4.8, 2.25, 1.5] })!;
  expect(rotated.roomPosition!.x).toBeGreaterThan(rotated.roomTarget!.x);
});

it('leaves a cramped or open room for manual placement', () => {
  const view = { ...camera, target: [...camera.target] as [number, number, number], pos: [2.5, 4.4, 1.5] as [number, number, number] };
  expect(diningFill(room, { ...table, position: { x: 2500, y: 4300 } }, view)).toBeUndefined();
  expect(diningFill({ ...room, walls: room.walls.slice(0, 2) }, table, view)).toBeUndefined();
});
