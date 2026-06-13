import { describe, expect, it } from 'vitest';
import {
  autoPlaceCabinetLinesInRoom,
  buildDesignStateFromEstimator,
  groupCabinetLinesByRoom,
  planAutoLayoutKitchen,
} from './estimator-bridge.service.js';
import type { DesignState } from '@lamna/types';

describe('buildDesignStateFromEstimator', () => {
  it('converts v1 a/b walls to start/end', () => {
    const state = buildDesignStateFromEstimator({
      schemaVersion: 1,
      walls: [{ id: 'w0', a: [0, 0], b: [4000, 0], thicknessMm: 120 }],
      rooms: [{ id: 'room-0', label: 'Kitchen' }],
    });
    expect(state.rooms[0]?.walls[0]).toMatchObject({
      start: { x: 0, y: 0 },
      end: { x: 4000, y: 0 },
      thickness: 120,
    });
    expect(state.rooms[0]?.category).toBe('kitchen');
  });

  it('auto-places kitchen cabinet lines via smartPlacement', () => {
    const state = buildDesignStateFromEstimator(
      {
        walls: [
          { a: [0, 0], b: [5000, 0] },
          { a: [5000, 0], b: [5000, 4000] },
          { a: [5000, 4000], b: [0, 4000] },
          { a: [0, 4000], b: [0, 0] },
        ],
        rooms: [{ label: 'Kitchen' }],
      },
      {
        cabinetLines: [
          { moduleName: 'Kitchen base (std)', quantity: 2 },
          { moduleName: 'Kitchen wall (std)', quantity: 1 },
        ],
      }
    );
    const mods = state.rooms[0]?.modules ?? [];
    expect(mods.length).toBe(3);
    expect(mods.every((m) => m.width > 0 && m.material === 'BWR Ply')).toBe(true);
  });

  it('places cabinets per room label in multi-room extraction', () => {
    const state = buildDesignStateFromEstimator(
      {
        walls: [{ a: [0, 0], b: [6000, 0] }],
        rooms: [
          { id: 'kitchen', label: 'Kitchen', boundaryMm: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]] },
          { id: 'bed', label: 'Master bedroom' },
        ],
      },
      {
        cabinetLines: [
          { moduleName: 'Kitchen base (std)', quantity: 2, roomLabel: 'Kitchen' },
          { moduleName: 'Wardrobe 2-door', quantity: 1, roomLabel: 'Master bedroom' },
        ],
      }
    );
    const kitchen = state.rooms.find((r) => r.id === 'kitchen');
    const bed = state.rooms.find((r) => r.id === 'bed');
    expect(kitchen?.modules.length).toBe(2);
    expect(bed?.modules.length).toBe(1);
    expect(bed?.modules[0]?.width).toBe(900);
  });
});

describe('groupCabinetLinesByRoom', () => {
  it('falls back unlabeled lines to first room', () => {
    const g = groupCabinetLinesByRoom([{ id: 'a', name: 'Kitchen' }], [
      { moduleName: 'Kitchen base (std)', quantity: 1 },
    ]);
    expect(g.get('a')?.length).toBe(1);
  });
});

describe('planAutoLayoutKitchen', () => {
  it('returns addModule patches for a walled room', () => {
    const state: DesignState = {
      designName: 'Test',
      rooms: [
        {
          id: 'r1',
          name: 'Kitchen',
          category: 'kitchen',
          walls: [
            { id: 'w1', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, height: 2750, thickness: 100 },
          ],
          modules: [],
        },
      ],
    };
    const patches = planAutoLayoutKitchen(state, 'r1');
    expect(patches.length).toBeGreaterThan(0);
    expect(patches.every((p) => p.op === 'addModule')).toBe(true);
  });
});

describe('autoPlaceCabinetLinesInRoom', () => {
  it('returns detached modules without mutating input', () => {
    const room = {
      walls: [{ id: 'w', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2750, thickness: 100 }],
      modules: [] as never[],
    };
    const out = autoPlaceCabinetLinesInRoom(room, [{ moduleName: 'Kitchen base (std)', quantity: 1 }]);
    expect(out.length).toBe(1);
    expect(room.modules.length).toBe(0);
  });

  it('does not stack modules at one point in a wall-less room', () => {
    const room = { walls: [] as never[], modules: [] as never[] };
    const out = autoPlaceCabinetLinesInRoom(
      room,
      [{ moduleName: 'Wardrobe 2-door', quantity: 3 }],
      { x: 1000, y: 1000 }
    );
    expect(out.length).toBe(3);
    const positions = new Set(out.map((m) => `${Math.round(m.x)}:${Math.round(m.y)}`));
    expect(positions.size).toBe(3);
  });
});
