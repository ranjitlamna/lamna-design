import { describe, expect, it } from 'vitest';
import { pickWallForView, pointInPolygon, pointInRoom, roomPolygon } from './geometry';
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
