/**
 * CI gate: same guillotine cutter as LamnaPlus `backend/cutlist-engine`.
 * Strip and cut-span checks stay skipped, matching `guillotineNesting.test.ts`
 * there: placed boxes already include kerf. Through-cuts and coverage stay on.
 */
import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import {
  GUILLOTINE_ALGORITHM_ID,
  nestPanelsGuillotine,
  validateGuillotineCutCoverage,
  validateGuillotineLayout,
  type GuillotineBoardLayout,
  type GuillotineMachine,
} from './nesting.js';

const board18 = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 4 };

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Side L',
  copies: 1,
  thick: 18,
  width: 560,
  length: 720,
  material: 'PLY-18',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
  ...over,
});

function assertCutsMatchLamnaPlus(b: GuillotineBoardLayout, machine: GuillotineMachine) {
  expect(
    validateGuillotineLayout(b, machine, board18.kerf, 0, {
      skipStripChecks: true,
      skipCutChecks: true,
    }).errors
  ).toEqual([]);
  expect(validateGuillotineCutCoverage(b).errors).toEqual([]);
  expect(b.cuts.length).toBeGreaterThan(0);
  for (const c of b.cuts.filter((x) => x.stage === 1)) {
    expect(c.lengthMm).toBe(board18.length);
    expect(c.axis).toBe('y');
  }
  for (const c of b.cuts.filter((x) => x.stage === 2)) {
    expect(c.axis).toBe('x');
  }
  if (machine === 'beam-saw') {
    expect(b.cuts.every((c) => c.stage !== 3)).toBe(true);
  } else {
    const heads = b.cuts.filter((c) => c.stage === 3);
    for (const c of heads) {
      expect(c.lengthMm).toBe(board18.width);
      expect(c.axis).toBe('x');
    }
    if (heads.length > 0) expect(b.cuts[b.cuts.length - 1]!.stage).toBe(3);
  }
}

function assertGolden(
  rows: CutlistRow[],
  machine: 'beam-saw' | 'panel-saw',
  maxWastePct: number
) {
  const res = nestPanelsGuillotine(rows, [board18], { machine });
  expect(res.algorithm).toBe(GUILLOTINE_ALGORITHM_ID);
  expect(res.algorithm).toBe('maxrects-guillotine@1');
  expect(res.machine).toBe(machine);
  expect(res.unplaced).toHaveLength(0);
  expect((1 - res.summary.overallUtilization) * 100).toBeLessThanOrEqual(maxWastePct);
  for (const b of res.boards) assertCutsMatchLamnaPlus(b, machine);
  return res;
}

describe('guillotine CI golden smoke (beam-saw)', () => {
  it('kitchen fixture', () => {
    assertGolden(
      [
        row({ panel: 'Left Panel', width: 560, length: 720, copies: 2 }),
        row({ panel: 'Bottom Panel', width: 964, length: 560, copies: 2 }),
        row({ panel: 'Shelf 1', width: 964, length: 542, copies: 2 }),
      ],
      'beam-saw',
      65
    );
  });

  it('grain-locked tall strips', () => {
    const res = assertGolden(
      [row({ panel: 'Upright', width: 300, length: 2000, grain: 'length', copies: 2 })],
      'beam-saw',
      80
    );
    expect(res.boards[0]!.placed.every((p) => !p.rotated)).toBe(true);
  });

  it('dense small parts', () => {
    assertGolden(
      [row({ panel: 'Drawer front', width: 450, length: 180, copies: 8 })],
      'beam-saw',
      80
    );
  });
});

describe('guillotine CI golden smoke (panel-saw)', () => {
  it('compact kitchen', () => {
    assertGolden(
      [
        row({ panel: 'Side L', width: 560, length: 720, copies: 4 }),
        row({ panel: 'Shelf', width: 964, length: 542, copies: 2 }),
      ],
      'panel-saw',
      65
    );
  });

  it('mixed strip heights', () => {
    assertGolden(
      [
        row({ panel: 'Tall', width: 400, length: 2100, copies: 1 }),
        row({ panel: 'Short', width: 600, length: 400, copies: 3 }),
      ],
      'panel-saw',
      75
    );
  });

  it('grain width forces rotation', () => {
    const res = assertGolden(
      [row({ panel: 'Rail', width: 300, length: 800, grain: 'width' })],
      'panel-saw',
      95
    );
    expect(res.boards[0]!.placed[0]!.rotated).toBe(true);
  });
});
