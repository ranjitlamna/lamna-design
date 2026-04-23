import { describe, it, expect } from 'vitest';
import type { Wall, Constraint } from '@lamna/types';
import { solveCassowary } from './cassowary.js';

const wall = (id: string, sx: number, sy: number, ex: number, ey: number): Wall => ({
  id,
  start: { x: sx, y: sy },
  end: { x: ex, y: ey },
  thickness: 100,
  height: 2700,
});

describe('solveCassowary', () => {
  it('snaps coincident endpoints together', () => {
    const walls: Wall[] = [
      wall('a', 0, 0, 1000, 0),
      wall('b', 990, 5, 1990, 5),
    ];
    const constraints: Constraint[] = [
      { id: 'c1', kind: 'coincident', refs: ['a', 'b'] },
    ];
    const res = solveCassowary(walls, constraints);
    expect(res.converged).toBe(true);
    const b = res.walls.find((w) => w.id === 'b')!;
    expect(b.start.x).toBe(1000);
    expect(b.start.y).toBe(0);
  });

  it('locks an axis-aligned wall to its X', () => {
    const walls: Wall[] = [wall('a', 100, 0, 105, 800)];
    const constraints: Constraint[] = [{ id: 'c1', kind: 'lockX', refs: ['a'] }];
    const res = solveCassowary(walls, constraints);
    const a = res.walls[0]!;
    expect(a.start.x).toBe(a.end.x);
  });

  it('projects collinear walls onto the same line', () => {
    const walls: Wall[] = [
      wall('a', 0, 0, 1000, 0),
      wall('b', 1100, 50, 2000, 60),
    ];
    const constraints: Constraint[] = [
      { id: 'c1', kind: 'collinear', refs: ['a', 'b'] },
    ];
    const res = solveCassowary(walls, constraints);
    const b = res.walls.find((w) => w.id === 'b')!;
    expect(b.start.y).toBeCloseTo(0, 6);
    expect(b.end.y).toBeCloseTo(0, 6);
  });
});
