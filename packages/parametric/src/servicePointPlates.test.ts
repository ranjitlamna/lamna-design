import { expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { roomServicePointPlates } from './servicePointPlates.js';

const outline = [[0, 0], [3500, 0], [3500, 2400], [0, 2400]];
const walls = outline.map(([x, y], i) => {
  const [endX, endY] = outline[(i + 1) % outline.length]!;
  return { id: `wall-${i}`, start: { x, y }, end: { x: endX, y: endY }, thickness: 120, height: 2700 };
}) as Space['walls'];

it('draws one socket on the inside face in either host wall direction', () => {
  const point = { id: 'socket', kind: 'socket' as const, wallId: 'wall-0', x: 800, y: 0,
    heightAboveFinishedFloorMm: 1050 };
  const original = roomServicePointPlates({ walls, servicePoints: [point] });
  const reversed = roomServicePointPlates({
    walls: walls.map(wall => ({ ...wall, start: wall.end, end: wall.start })),
    servicePoints: [point],
  });
  expect(original).toHaveLength(4);
  expect(reversed).toHaveLength(4);
  for (const parts of [original, reversed]) {
    const plate = parts[0]!;
    expect(plate.x + plate.width / 2).toBeCloseTo(800);
    expect(plate.z + plate.depth / 2).toBeCloseTo(63);
    expect(plate.y).toBe(1050);
  }
});

it('keeps notes and points inside openings out of the render', () => {
  const point = { id: 'switch', kind: 'switch' as const, x: 800, y: 0, heightAboveFinishedFloorMm: 1050 };
  const doors = [{ id: 'door', wallId: 'wall-0', position: 500, width: 900, height: 2100 }] as Space['doors'];
  expect(roomServicePointPlates({ walls, doors, servicePoints: [point] })).toEqual([]);
  expect(roomServicePointPlates({ walls, doors, servicePoints: [{ ...point, wallId: 'wall-0' }] })).toEqual([]);
});
