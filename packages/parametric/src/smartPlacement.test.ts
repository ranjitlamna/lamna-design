import { describe, it, expect } from 'vitest';
import { smartPlace } from './smartPlacement.js';
import type { Wall } from '@lamna/types';

const wall = (id: string, sx: number, sy: number, ex: number, ey: number): Wall => ({
  id,
  start: { x: sx, y: sy },
  end: { x: ex, y: ey },
  height: 2700,
  thickness: 100,
});

describe('smartPlace', () => {
  it('snaps the cabinet back to the nearest wall and orients front outward', () => {
    const r = smartPlace({
      drop: { x: 1000, y: 200 },
      width: 600,
      depth: 580,
      walls: [wall('w1', 0, 0, 4000, 0)],
      modules: [],
    });
    expect(r.snappedToWall).toBe(true);
    expect(r.wallId).toBe('w1');
    // Centre should sit (depth/2) inside the room (positive y because drop was above wall).
    expect(r.position.y).toBeCloseTo(290, 0);
  });

  it('falls back when no wall is within threshold', () => {
    const r = smartPlace({
      drop: { x: 5000, y: 5000 },
      width: 600,
      depth: 580,
      walls: [wall('w1', 0, 0, 1000, 0)],
      modules: [],
      wallSnapThreshold: 500,
    });
    expect(r.snappedToWall).toBe(false);
    expect(r.position).toEqual({ x: 5000, y: 5000 });
  });

  it('slides along the wall when colliding with an existing module', () => {
    const r = smartPlace({
      drop: { x: 0, y: 200 },
      width: 600,
      depth: 580,
      walls: [wall('w1', -2000, 0, 2000, 0)],
      modules: [
        { id: 'm1', x: 0, y: 290, width: 600, depth: 580, orientation: 0 },
      ],
    });
    expect(r.snappedToWall).toBe(true);
    expect(r.slid).toBe(true);
  });
});
