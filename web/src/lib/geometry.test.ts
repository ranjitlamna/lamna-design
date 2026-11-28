import { describe, expect, it } from 'vitest';
import {
  bestElevationFacingForWall,
  pickWallForView,
  pointInPolygon,
  pointInRoom,
  roomFaceAreas,
  roomPolygon,
} from './geometry';
import type { Space } from '@lamna/types';

const rect: Space = {
  id: 'r1',
  name: 'Rect',
  walls: [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 },
    { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 100 },
    { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 100 },
    { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 100 },
  ],
  modules: [],
};

describe('roomPolygon', () => {
  it('walks a rectangle to four vertices', () => {
    const poly = roomPolygon(rect);
    expect(poly).toHaveLength(4);
  });

  it('returns empty for no walls', () => {
    expect(roomPolygon({ ...rect, walls: [] })).toEqual([]);
  });
});

describe('roomFaceAreas', () => {
  it('separates the 3600 × 3000 centreline from the 150 mm clear area', () => {
    const kitchen: Space = {
      id: 'k',
      name: 'Kitchen',
      walls: [
        { id: 'a', start: { x: 0, y: 0 }, end: { x: 3600, y: 0 }, height: 2700, thickness: 150 },
        { id: 'b', start: { x: 3600, y: 0 }, end: { x: 3600, y: 3000 }, height: 2700, thickness: 150 },
        { id: 'c', start: { x: 3600, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 150 },
        { id: 'd', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 150 },
      ],
      modules: [],
    };
    const areas = roomFaceAreas(kitchen);
    expect(areas?.centrelineM2).toBeCloseTo(10.8, 4);
    expect(areas?.insideM2).toBeCloseTo(9.8325, 4);
  });
});

describe('pointInPolygon', () => {
  it('returns true for an interior point', () => {
    expect(pointInRoom({ x: 2000, y: 1500 }, rect)).toBe(true);
  });
  it('returns false for an exterior point', () => {
    expect(pointInRoom({ x: 9000, y: 9000 }, rect)).toBe(false);
  });
  it('handles degenerate polygons', () => {
    expect(pointInPolygon({ x: 0, y: 0 }, [])).toBe(false);
  });
});

describe('pickWallForView', () => {
  it('picks the right wall for the front view (south facing)', () => {
    // The wall whose outward normal points -y (toward viewer) should win.
    const w = pickWallForView(rect, 'front');
    expect(w?.id).toBe('w1');
  });
  it('picks the opposing wall for the back view', () => {
    const w = pickWallForView(rect, 'back');
    expect(w?.id).toBe('w3');
  });
});

describe('bestElevationFacingForWall', () => {
  it('returns front for the north wall of the rectangle', () => {
    const w1 = rect.walls[0]!;
    expect(bestElevationFacingForWall(w1)).toBe('front');
  });
  it('returns back for the south wall', () => {
    const w3 = rect.walls[2]!;
    expect(bestElevationFacingForWall(w3)).toBe('back');
  });
});
