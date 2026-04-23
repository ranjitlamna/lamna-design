import { describe, expect, it } from 'vitest';
import type { DesignState, Module } from '@lamna/types';
import { compareDesignStates } from './designVersionDiff.js';

const baseRoom = (modules: Module[]): DesignState =>
  ({
    designName: 'Test',
    rooms: [
      {
        id: 'r1',
        name: 'Room',
        walls: [],
        modules,
      },
    ],
  }) as DesignState;

const mod = (id: string, x: number): Module => ({
  id,
  type: 'base',
  x,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'mdf-18',
});

describe('compareDesignStates', () => {
  it('reports added / removed / changed modules', () => {
    const a = baseRoom([mod('m1', 0)]);
    const b = baseRoom([mod('m1', 100), mod('m2', 800)]);
    const d = compareDesignStates(a, b);
    expect(d.modulesRemoved).toEqual([]);
    expect(d.modulesAdded).toContain('m2');
    expect(d.modulesChanged).toContain('m1');
    expect(d.summary).toContain('Quote');
  });
});
