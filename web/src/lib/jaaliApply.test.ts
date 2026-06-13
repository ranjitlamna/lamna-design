import { describe, expect, it } from 'vitest';
import type { Module, Space } from '@lamna/types';
import {
  buildJaaliSweepsAndOps,
  expectedJaaliInstanceCount,
  previewJaaliCutlist,
} from './jaaliApply';

const target: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'White Laminate',
};

const room: Space = {
  id: 'r1',
  name: 'Kitchen',
  walls: [],
  modules: [target],
};

describe('jaaliApply', () => {
  it('buildJaaliSweepsAndOps creates grid cutters + CSG ops', () => {
    const { sweepsToAdd, csgOps } = buildJaaliSweepsAndOps(
      target,
      room,
      { kind: 'rect', widthMm: 80, heightMm: 120, elevationMm: 200 },
      { mode: 'grid', countX: 3, countY: 4, dxMm: 120, dyMm: 120 },
      { sweep: () => `sw-${Math.random()}`, csg: () => `csg-${Math.random()}` }
    );
    expect(sweepsToAdd).toHaveLength(12);
    expect(csgOps).toHaveLength(12);
    expect(csgOps.every((o) => o.op === 'subtract')).toBe(true);
  });

  it('previewJaaliCutlist reports back-panel holes for 3×4 grid', () => {
    const preview = previewJaaliCutlist(
      target,
      room,
      { kind: 'rect', widthMm: 80, heightMm: 120, elevationMm: 200 },
      { mode: 'grid', countX: 3, countY: 4, dxMm: 120, dyMm: 120 },
      { sweep: () => 'preview-sw', csg: () => 'preview-csg' }
    );
    expect(preview.holeCount).toBe(12);
    expect(preview.backPanel?.panel).toBe('Back Panel');
  });

  it('expectedJaaliInstanceCount matches grid dimensions', () => {
    expect(expectedJaaliInstanceCount({ mode: 'grid', countX: 3, countY: 4, dxMm: 100, dyMm: 100 })).toBe(12);
  });
});
