import { expect, it } from 'vitest';
import type { BlenderCamera } from '@lamna/parametric';
import type { DecorInstance, Space } from '@lamna/types';
import { furnitureFill, supportsFurnitureFill } from './furnitureFill';

const corners = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4500 }, { x: 0, y: 4500 }];
const room: Space = {
  id: 'room', name: 'Furnished room', modules: [], doors: [], windows: [],
  walls: corners.map((start, i) => ({
    id: 'wall-' + i, start, end: corners[(i + 1) % corners.length]!, height: 2700, thickness: 150,
  })),
};
const chair: DecorInstance = {
  id: 'chair', catalogItemId: 'built-in:decor:chair-test',
  catalogModel: { name: 'Chair', decorKind: 'chair', defaultWidth: 550, defaultDepth: 580, defaultHeight: 800 },
  position: { x: 2500, y: 2250 }, orientation: 25, scale: 1, z: 0,
};
const view: BlenderCamera = { pos: [2.5, 4.2, 1.5], target: [2.5, 2.25, .65], fovDeg: 59 };

it('chooses the visible side of the furniture and meters the same room-fixed surface', () => {
  const north = furnitureFill(room, chair, view, false)!;
  const south = furnitureFill(room, chair, { ...view, pos: [2.5, .4, 1.5] }, true)!;
  expect(north).toMatchObject({ ambientPercent: 35, meterAtAim: true, kelvin: 5600, reflections: false });
  expect(south).toMatchObject({ ambientPercent: 35, meterAtAim: true, kelvin: 3200, reflections: false });
  expect(north.roomTarget).toEqual(south.roomTarget);
  expect(north.roomPosition!.y).toBeGreaterThan(north.roomTarget!.y);
  expect(south.roomPosition!.y).toBeLessThan(south.roomTarget!.y);
});

it('rejects an aperture straddling the wall and selections without a closed room', () => {
  expect(furnitureFill(room, { ...chair, position: { x: 250, y: 2250 } },
    { ...view, pos: [.25, 4.2, 1.5] }, true)).toBeUndefined();
  expect(furnitureFill({ ...room, walls: room.walls.slice(0, 2) }, chair, view, false)).toBeUndefined();
  expect(supportsFurnitureFill({ ...chair, catalogModel: { ...chair.catalogModel!, decorKind: 'plant' } })).toBe(false);
});

it('clears a dropped ceiling or skips the suggestion if there is too little headroom', () => {
  const dropped = { ...room, falseCeiling: { enabled: true, dropMm: 500 } };
  expect(furnitureFill(dropped, chair, view, true)?.roomPosition?.z).toBe(1740);
  expect(furnitureFill({ ...room, falseCeiling: { enabled: true, dropMm: 1350 } }, chair, view, false)).toBeUndefined();
});
