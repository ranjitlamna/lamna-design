import { describe, expect, it } from 'vitest';
import type { DesignState, Module } from '@lamna/types';
import { modulesOnSameWallRun, resolveModuleInDesign } from './resolveModuleSelection';

function mod(partial: Partial<Module> & Pick<Module, 'id' | 'type' | 'x' | 'y'>): Module {
  return {
    width: 600,
    height: 720,
    depth: 560,
    thick: 18,
    material: 'mdf-18',
    shelves: 0,
    drawers: 0,
    ...partial,
  };
}

const baseState = (): DesignState =>
  ({
    designName: 'Test',
    rooms: [
      {
        id: 'room-a',
        name: 'Kitchen',
        walls: [],
        modules: [
          mod({ id: 'm1', type: 'base', x: 0, y: 0 }),
          mod({ id: 'm2', type: 'base', x: 600, y: 0 }),
        ],
      },
      {
        id: 'room-b',
        name: 'Bedroom',
        walls: [],
        modules: [mod({ id: 'm9', type: 'wall', x: 0, y: 0 })],
      },
    ],
  }) as unknown as DesignState;

describe('resolveModuleInDesign', () => {
  it('finds module in non-selected room', () => {
    const hit = resolveModuleInDesign(baseState(), 'm9');
    expect(hit?.room.id).toBe('room-b');
    expect(hit?.module.id).toBe('m9');
  });

  it('returns null for missing id', () => {
    expect(resolveModuleInDesign(baseState(), 'missing')).toBeNull();
  });
});

describe('modulesOnSameWallRun', () => {
  it('groups adjacent modules in same band', () => {
    const room = baseState().rooms[0]!;
    const run = modulesOnSameWallRun(room, 'm1');
    expect(run.map((m) => m.id).sort()).toEqual(['m1', 'm2']);
  });

  it('returns solo module when isolated', () => {
    const room = baseState().rooms[1]!;
    expect(modulesOnSameWallRun(room, 'm9')).toHaveLength(1);
  });
});
