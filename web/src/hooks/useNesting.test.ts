import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { GUILLOTINE_ALGORITHM_ID, type GuillotineBoardLayout } from '@lamna/parametric';
import { runLocalNest } from './useNesting';

const row = (panel: string, w: number, l: number, copies = 1): CutlistRow => ({
  panel,
  copies,
  thick: 18,
  width: w,
  length: l,
  material: 'PLY-18',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
});

const board = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 4 };

describe('runLocalNest guillotine fallback', () => {
  it('produces guillotine-strip@1 layout for beam-saw when Plus unreachable', () => {
    const res = runLocalNest(
      [row('Side L', 560, 720, 2), row('Shelf', 964, 542, 1)],
      [board],
      'beam-saw'
    );
    expect(res.source).toBe('local');
    expect(res.algorithm).toBe(GUILLOTINE_ALGORITHM_ID);
    expect(res.machine).toBe('beam-saw');
    expect((res.boards[0] as GuillotineBoardLayout).cuts?.length).toBeGreaterThan(0);
    expect(res.unplaced).toHaveLength(0);
  });

  it('produces guillotine layout for panel-saw mode', () => {
    const res = runLocalNest([row('Side L', 560, 720, 4)], [board], 'panel-saw');
    expect(res.algorithm).toBe(GUILLOTINE_ALGORITHM_ID);
    expect(res.machine).toBe('panel-saw');
    expect(res.summary.placedRectCount).toBe(4);
  });

  it('uses maxrects for cnc-router local path', () => {
    const res = runLocalNest([row('A', 400, 600), row('B', 400, 600)], [board], 'cnc-router');
    expect(res.algorithm).toBeUndefined();
    expect(res.machine).toBe('cnc-router');
    expect(res.boards[0]?.placed).toHaveLength(2);
  });

  it('uses trueshape-simple@1 when algorithm requested', () => {
    const res = runLocalNest([row('A', 800, 400)], [board], 'cnc-router', 'trueshape-simple@1');
    expect(res.algorithm).toBe('trueshape-simple@1');
    expect(res.trueAreaMm2).toBeGreaterThan(0);
  });
});
