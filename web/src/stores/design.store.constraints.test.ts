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

  it('retains wall undo after a save echo omits undefined optional fields', () => {
    const store = useDesignStore.getState();
    expect(store.translateWall('r1', 'w1', 125, 40)).toBe(true);
    const moved = useDesignStore.getState();
    moved.markSaved(2, moved.revision);
    moved.hydrateFromServer(JSON.parse(JSON.stringify(moved.state)), 2);
    useDesignStore.temporal.getState().undo();
    expect(useDesignStore.getState().state.rooms[0]!.walls[0]!.start).toEqual({ x: 0, y: 0 });
    useDesignStore.temporal.getState().redo();
    expect(useDesignStore.getState().state.rooms[0]!.walls[0]!.start).toEqual({ x: 125, y: 40 });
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

  it('replaces a wall length lock and keeps the rectangle closed', () => {
    const walls = [
      { id: 'A', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thickness: 150, height: 2700 },
      { id: 'B', start: { x: 5000, y: 0 }, end: { x: 5000, y: 4000 }, thickness: 150, height: 2700 },
      { id: 'C', start: { x: 5000, y: 4000 }, end: { x: 0, y: 4000 }, thickness: 150, height: 2700 },
      { id: 'D', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, thickness: 150, height: 2700 },
    ];
    useDesignStore.getState().setState(
      { designName: 'closed', rooms: [{ id: 'r1', name: 'Room', walls, modules: [] }] },
      { resetHistory: true },
    );
    useDesignStore.getState().addConstraint('r1', { id: 'lock-1', kind: 'lockDim', refs: ['A'], value: 3600 });
    useDesignStore.getState().addConstraint('r1', { id: 'lock-2', kind: 'lockDim', refs: ['A'], value: 4200 });
    const room = useDesignStore.getState().state.rooms[0]!;
    const locks = (room.constraints ?? []).filter((c) => c.kind === 'lockDim');
    expect(locks).toHaveLength(1);
    expect(locks[0]!.value).toBe(4200);
    const A = room.walls.find((w) => w.id === 'A')!;
    const B = room.walls.find((w) => w.id === 'B')!;
    expect(A.end).toEqual({ x: 4200, y: 0 });
    expect(B.start).toEqual({ x: 4200, y: 0 });
    expect(B.end).toEqual({ x: 4200, y: 4000 });
  });

  it('undo restores the whole rectangle and a second room stays put', () => {
    const walls = [
      { id: 'A', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thickness: 150, height: 2700 },
      { id: 'B', start: { x: 5000, y: 0 }, end: { x: 5000, y: 4000 }, thickness: 150, height: 2700 },
      { id: 'C', start: { x: 5000, y: 4000 }, end: { x: 0, y: 4000 }, thickness: 150, height: 2700 },
      { id: 'D', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, thickness: 150, height: 2700 },
    ];
    const other = walls.map((wall) => ({ ...wall, id: `o-${wall.id}` }));
    useDesignStore.getState().setState(
      {
        designName: 'two rooms',
        rooms: [
          { id: 'r1', name: 'One', walls, modules: [] },
          { id: 'r2', name: 'Other floor', walls: other, modules: [] },
        ],
      },
      { resetHistory: true },
    );
    useDesignStore.getState().addConstraint('r1', { id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 });
    useDesignStore.temporal.getState().undo();
    const rooms = useDesignStore.getState().state.rooms;
    expect(rooms[0]!.walls.find((w) => w.id === 'A')!.end).toEqual({ x: 5000, y: 0 });
    expect(rooms[1]!.walls.find((w) => w.id === 'o-A')!.end).toEqual({ x: 5000, y: 0 });
  });

  it('rebuilds the door chain when the opening moves', () => {
    const wall = { id: 'A', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, thickness: 150, height: 2700 };
    useDesignStore.getState().setState(
      {
        designName: 'door',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [wall],
            modules: [],
            doors: [{ id: 'd1', wallId: 'A', position: 1896, width: 900, height: 2100 }],
            dimensions: [
              { id: 'overall', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, offset: 600 },
              { id: 'jamb', start: { x: 0, y: 0 }, end: { x: 1896, y: 0 }, offset: 200 },
              { id: 'leaf', start: { x: 1896, y: 0 }, end: { x: 2796, y: 0 }, offset: 200 },
              { id: 'rest', start: { x: 2796, y: 0 }, end: { x: 4200, y: 0 }, offset: 200 },
              { id: 'width', start: { x: 1896, y: 0 }, end: { x: 2796, y: 0 }, offset: -200 },
              { id: 'note', start: { x: 100, y: 0 }, end: { x: 400, y: 0 }, label: 'check site' },
            ],
          },
        ],
      },
      { resetHistory: true },
    );
    useDesignStore.getState().updateDoor('r1', 'd1', { position: 1000 });
    const dims = useDesignStore.getState().state.rooms[0]!.dimensions ?? [];
    const note = dims.find((dim) => dim.id === 'note');
    const lengths = dims
      .filter((dim) => dim.id !== 'note')
      .map((dim) => Math.round(Math.hypot(dim.end.x - dim.start.x, dim.end.y - dim.start.y)));
    expect(note?.label).toBe('check site');
    expect(lengths).toEqual([4200, 1000, 900, 2300, 900]);
  });
});

it('resizes only the edited profile axis and preserves an explicitly replaced outline', () => {
  const store = useDesignStore.getState();
  const original = { kind: 'polygon' as const, uvPoints: [{ u: -450, v: -350 }, { u: 450, v: -350 }, { u: -450, v: 350 }] };
  const mod = { id: 'plinth', type: 'massing' as const, width: 1000, depth: 700, height: 850,
    x: 650, y: 450, thick: 18, shelves: 0, drawers: 0, material: 'Walnut', massingProfile: original };
  store.setState({ designName: 'Profile', rooms: [{ id: 'shop', name: 'Shop', walls: [], modules: [mod] }] }, { resetHistory: true });
  store.updateModule('shop', 'plinth', { width: 1200 });
  const current = () => useDesignStore.getState().state.rooms[0]!.modules[0]!;
  expect(current().massingProfile!.uvPoints[0]).toEqual({ u: -600, v: -350 });
  expect(current().x).toBe(650);
  store.updateModule('shop', 'plinth', { width: 900, massingProfile: original });
  expect(current().massingProfile).toEqual(original);
});
