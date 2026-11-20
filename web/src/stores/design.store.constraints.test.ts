import { beforeEach, describe, expect, it } from 'vitest';
import { useDesignStore } from './design.store';

describe('updateWall enforces constraints', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(
      {
        designName: 'constraints',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [
              { id: 'w1', start: { x: 0, y: 0 }, end: { x: 0, y: 1000 }, thickness: 150, height: 2700 },
            ],
            modules: [],
            constraints: [{ id: 'c1', kind: 'lockX', refs: ['w1'] }],
          },
        ],
      },
      { resetHistory: true }
    );
  });

  it('snaps a lockX wall back to a vertical line when the end point moves', () => {
    useDesignStore.getState().updateWall('r1', 'w1', { end: { x: 400, y: 1000 } });
    const wall = useDesignStore.getState().state.rooms[0]!.walls[0]!;
    expect(wall.end.x).toBe(0);
    expect(wall.end.y).toBe(1000);
    expect(wall.start).toEqual({ x: 0, y: 0 });
  });

  it('solves a new parallel constraint before the next wall edit', () => {
    useDesignStore.getState().setState(
      {
        designName: 'constraints',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [
              { id: 'w1', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 }, thickness: 150, height: 2700 },
              { id: 'w2', start: { x: 1000, y: 0 }, end: { x: 1000, y: 800 }, thickness: 150, height: 2700 },
            ],
            modules: [],
          },
        ],
      },
      { resetHistory: true }
    );
    useDesignStore.getState().addConstraint('r1', { id: 'c-par', kind: 'parallel', refs: ['w1', 'w2'] });
    const walls = useDesignStore.getState().state.rooms[0]!.walls;
    const kept = walls.find((w) => w.id === 'w1')!;
    const turned = walls.find((w) => w.id === 'w2')!;
    expect(kept.end).toEqual({ x: 1000, y: 0 });
    expect(turned.end.y).toBeCloseTo(turned.start.y, 3);
    expect(turned.end.x).toBeCloseTo(1800, 3);
  });
});
