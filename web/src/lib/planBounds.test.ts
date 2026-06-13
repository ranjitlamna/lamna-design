import { describe, expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { boundsForRoom, cameraForBounds } from './planBounds';

const roomWithWalls: Space = {
  id: 'room-1',
  name: 'Test',
  walls: [
    {
      id: 'w1',
      start: { x: 0, y: 0 },
      end: { x: 4000, y: 0 },
      height: 2700,
      thickness: 150,
    },
    {
      id: 'w2',
      start: { x: 4000, y: 0 },
      end: { x: 4000, y: 3000 },
      height: 2700,
      thickness: 150,
    },
  ],
  modules: [],
};

describe('planBounds', () => {
  it('boundsForRoom contains all wall endpoints', () => {
    const b = boundsForRoom(roomWithWalls);
    expect(b).not.toBeNull();
    expect(b!.minX).toBeLessThanOrEqual(0);
    expect(b!.maxX).toBeGreaterThanOrEqual(4000);
    expect(b!.maxY).toBeGreaterThanOrEqual(3000);
  });

  it('cameraForBounds fits known walls with margin', () => {
    const b = boundsForRoom(roomWithWalls)!;
    const viewport = { width: 800, height: 600 };
    const cam = cameraForBounds(b, viewport, 0.1);
    const toScreen = (x: number, y: number) => ({
      sx: x * cam.scale + cam.offsetX,
      sy: y * cam.scale + cam.offsetY,
    });
    for (const c of [
      { x: b.minX, y: b.minY },
      { x: b.maxX, y: b.maxY },
    ]) {
      const { sx, sy } = toScreen(c.x, c.y);
      expect(sx).toBeGreaterThanOrEqual(-1);
      expect(sy).toBeGreaterThanOrEqual(-1);
      expect(sx).toBeLessThanOrEqual(viewport.width + 1);
      expect(sy).toBeLessThanOrEqual(viewport.height + 1);
    }
    expect(cam.scale).toBeGreaterThan(0);
  });

  it('returns null for empty room', () => {
    const empty: Space = { id: 'e', name: 'Empty', walls: [], modules: [] };
    expect(boundsForRoom(empty)).toBeNull();
  });
});
