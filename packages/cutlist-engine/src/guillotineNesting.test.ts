import { describe, expect, it } from 'vitest';
import type { CutlistRow } from './types.js';
import {
  GUILLOTINE_ALGORITHM_ID,
  nestPanelsGuillotine,
  validateGuillotineLayout,
  buildGuillotineLayoutFromPlacements,
  type GuillotineBoardLayout,
} from './guillotineNesting.js';
import {
  guillotineCutListText,
  validateGuillotineCutCoverage,
} from './sawingOrder.js';
import { renderGuillotineBoardSvg } from './guillotineDiagram.js';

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

const kitchen18mm: CutlistRow[] = [
  row({ panel: 'Left Panel', width: 560, length: 720, copies: 2 }),
  row({ panel: 'Right Panel', width: 560, length: 720, copies: 2 }),
  row({ panel: 'Bottom Panel', width: 964, length: 560, copies: 2 }),
  row({ panel: 'Top Panel', width: 964, length: 560, copies: 1 }),
  row({ panel: 'Back Panel', width: 964, length: 684, copies: 1 }),
  row({ panel: 'Shelf 1', width: 964, length: 542, copies: 2 }),
];

function assertGoldenFixture(
  rows: CutlistRow[],
  machine: 'beam-saw' | 'panel-saw',
  maxWastePct: number
) {
  const res = nestPanelsGuillotine(rows, [board18], { machine });
  expect(res.unplaced).toHaveLength(0);
  expect((1 - res.summary.overallUtilization) * 100).toBeLessThanOrEqual(maxWastePct);
  for (const b of res.boards) {
    expect(validateGuillotineLayout(b, machine, board18.kerf, 0, { skipStripChecks: true, skipCutChecks: true }).errors).toEqual([]);
    expect(validateGuillotineCutCoverage(b).errors).toEqual([]);
  }
  return res;
}

describe('guillotine golden fixtures (beam-saw)', () => {
  it('kitchen 18mm — bounded waste', () => {
    const res = assertGoldenFixture(kitchen18mm, 'beam-saw', 65);
    expect(res.summary.placedRectCount).toBe(10);
  });

  it('dense drawer fronts', () => {
    assertGoldenFixture(
      [row({ panel: 'Drawer front', width: 450, length: 180, copies: 8 })],
      'beam-saw',
      80
    );
  });

  it('grain-locked uprights never rotate', () => {
    const res = assertGoldenFixture(
      [row({ panel: 'Upright', width: 300, length: 2000, grain: 'length', copies: 2 })],
      'beam-saw',
      80
    );
    expect(res.boards[0]!.placed.every((p) => !p.rotated)).toBe(true);
  });
});

describe('guillotine golden fixtures (panel-saw)', () => {
  const compactKitchen: CutlistRow[] = [
    row({ panel: 'Side L', width: 560, length: 720, copies: 4 }),
    row({ panel: 'Shelf', width: 964, length: 542, copies: 2 }),
  ];

  it('compact kitchen — bounded waste', () => {
    const res = assertGoldenFixture(compactKitchen, 'panel-saw', 65);
    expect(res.summary.placedRectCount).toBe(6);
  });

  it('mixed strip heights', () => {
    assertGoldenFixture(
      [
        row({ panel: 'Tall', width: 400, length: 2100, copies: 1 }),
        row({ panel: 'Short', width: 600, length: 400, copies: 3 }),
      ],
      'panel-saw',
      75
    );
  });

  it('retries stock sheets until long grained strips are placed (regression)', () => {
    const board = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 3.2 };
    const rows: CutlistRow[] = [
      row({ panel: 'FRAME PANEL', width: 100, length: 2420, grain: 'length', copies: 12 }),
      row({ panel: 'FRAME PATTA', width: 55, length: 2420, grain: 'length', copies: 8 }),
      row({ panel: 'PANEL-2420', width: 1200, length: 2420, grain: 'length', copies: 2 }),
      row({ panel: 'PANEL-1200', width: 1200, length: 1200, grain: 'length', copies: 1 }),
    ];
    const res = nestPanelsGuillotine(rows, [board], { machine: 'beam-saw', stockTrim: 5 });
    expect(res.unplaced).toHaveLength(0);
    expect(res.summary.placedRectCount).toBe(23);
  });

  it('grain width forces rotation', () => {
    const res = assertGoldenFixture(
      [row({ panel: 'Rail', width: 300, length: 800, grain: 'width' })],
      'panel-saw',
      95
    );
    expect(res.boards[0]!.placed[0]!.rotated).toBe(true);
  });
});

describe('guillotine manual pattern edit', () => {
  it('buildGuillotineLayoutFromPlacements rebuilds cuts from placements', () => {
    const res = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    const source = res.boards[0]!;
    const { layout, errors } = buildGuillotineLayoutFromPlacements(
      board18,
      source.placed,
      'beam-saw',
      { stockTrim: 5, trimMm: 0 },
    );
    expect(errors).toEqual([]);
    expect(layout.cuts.length).toBeGreaterThan(0);
    expect(layout.placed).toHaveLength(source.placed.length);
  });
});

describe('guillotine cut coverage', () => {
  it('releases every placed panel exactly once on kitchen fixture', () => {
    const res = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    for (const b of res.boards) {
      const cov = validateGuillotineCutCoverage(b);
      expect(cov.errors, cov.errors.join('; ')).toEqual([]);
    }
  });

  it('cut list text includes numbered stages', () => {
    const res = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    const text = guillotineCutListText(res);
    expect(text).toContain(GUILLOTINE_ALGORITHM_ID);
    expect(text).toMatch(/cut 1 · (rip|crosscut|head)/);
    expect(text).toMatch(/saw span \d+ mm/);
    expect(text).toMatch(/kerf \d+ mm/);
    for (const line of text.split('\n')) {
      const cross = line.match(/crosscut .* · saw span (\d+) mm · part (\d+) mm · kerf (\d+) mm/);
      if (!cross) continue;
      expect(Number(cross[2]) + Number(cross[3])).toBe(Number(cross[1]));
    }
  });
});

describe('guillotine board SVG', () => {
  it('renders deterministic snapshot for compact fixture', () => {
    const res = nestPanelsGuillotine(
      [row({ panel: 'Side L', width: 560, length: 720, copies: 2 })],
      [board18],
      { machine: 'beam-saw' }
    );
    const layout = res.boards[0]!;
    const svg = renderGuillotineBoardSvg(layout, { idPrefix: 'snap', widthPx: 400, heightPx: 200 });
    expect(svg).toMatchSnapshot();
    expect(svg).toContain('Side L');
    expect(svg).toContain('data-board-index="0"');
    if (layout.cuts.length > 0) {
      expect(svg).toContain(`>${layout.cuts[0]!.cutNumber}<`);
    }
  });
});

describe('maxrects-guillotine@1', () => {
  it('places kitchen fixture on beam-saw with bounded waste', () => {
    const res = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    expect(res.algorithm).toBe(GUILLOTINE_ALGORITHM_ID);
    expect(res.machine).toBe('beam-saw');
    expect(res.unplaced).toHaveLength(0);
    expect(res.summary.placedRectCount).toBe(10);
    expect(res.boards.length).toBeGreaterThanOrEqual(1);
    expect((1 - res.summary.overallUtilization) * 100).toBeLessThanOrEqual(65);
    for (const b of res.boards) {
      expect(b.cuts.length).toBeGreaterThan(0);
      const v = validateGuillotineLayout(b, 'beam-saw', board18.kerf, 0, { skipStripChecks: true, skipCutChecks: true });
      expect(v.errors).toEqual([]);
      const cov = validateGuillotineCutCoverage(b);
      expect(cov.errors).toEqual([]);
    }
  });

  it('places compact fixture on panel-saw with bounded waste', () => {
    const compactKitchen: CutlistRow[] = [
      row({ panel: 'Side L', width: 560, length: 720, copies: 4 }),
      row({ panel: 'Shelf', width: 964, length: 542, copies: 2 }),
    ];
    const res = nestPanelsGuillotine(compactKitchen, [board18], { machine: 'panel-saw' });
    expect(res.unplaced).toHaveLength(0);
    expect(res.summary.placedRectCount).toBe(6);
    expect((1 - res.summary.overallUtilization) * 100).toBeLessThanOrEqual(65);
    for (const b of res.boards) {
      const v = validateGuillotineLayout(b, 'panel-saw', board18.kerf, 0, { skipStripChecks: true, skipCutChecks: true });
      expect(v.errors).toEqual([]);
      const cov = validateGuillotineCutCoverage(b);
      expect(cov.errors).toEqual([]);
    }
  });

  it('never rotates grain-locked panels', () => {
    const res = nestPanelsGuillotine(
      [row({ length: 2000, width: 300, grain: 'length' })],
      [board18],
      { machine: 'beam-saw' }
    );
    expect(res.boards[0]!.placed[0]!.rotated).toBe(false);
  });

  it('forces rotation for grain=width panels', () => {
    const res = nestPanelsGuillotine(
      [row({ length: 800, width: 300, grain: 'width' })],
      [board18],
      { machine: 'beam-saw' }
    );
    expect(res.unplaced).toHaveLength(0);
    expect(res.boards[0]!.placed[0]!.rotated).toBe(true);
  });

  it('beam-saw rip cuts span full usable board length (through cut)', () => {
    const res = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    for (const b of res.boards) {
      for (const c of b.cuts.filter((x) => x.stage === 1)) {
        expect(c.lengthMm).toBe(board18.length);
        expect(c.axis).toBe('y');
      }
      for (const c of b.cuts.filter((x) => x.stage === 2)) {
        expect(c.axis).toBe('x');
      }
    }
  });

  it('panel-saw head cuts are last, full-width through cuts', () => {
    const compactKitchen: CutlistRow[] = [
      row({ panel: 'Side L', width: 560, length: 720, copies: 4 }),
      row({ panel: 'Shelf', width: 964, length: 542, copies: 2 }),
    ];
    const res = nestPanelsGuillotine(compactKitchen, [board18], { machine: 'panel-saw' });
    for (const b of res.boards) {
      const headCuts = b.cuts.filter((x) => x.stage === 3);
      for (const c of headCuts) {
        expect(c.lengthMm).toBe(board18.width);
        expect(c.axis).toBe('x');
      }
      if (headCuts.length > 0) {
        const last = b.cuts[b.cuts.length - 1]!;
        expect(last.stage).toBe(3);
      }
    }
  });

  it('default shop-flow does not change guillotine cuts vs explicit stackHeight 1', () => {
    const a = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    const b = nestPanelsGuillotine(kitchen18mm, [board18], {
      machine: 'beam-saw',
      stackHeight: 1,
      maxOpenStacks: 0,
      beamSearch: false,
    });
    expect(a.boards.map((x) => x.cuts)).toEqual(b.boards.map((x) => x.cuts));
    expect(a.stacking?.sawOps).toBe(a.stacking?.unstackedSawOps);
    expect(a.machine).toBe('beam-saw');
    expect(a.boards.every((board) => board.cuts.every((c) => c.stage !== 3))).toBe(true);
  });

  it('beamSearch pick stays beam-saw through-cuts (no stage-3 heads)', () => {
    const res = nestPanelsGuillotine(kitchen18mm, [board18], {
      machine: 'beam-saw',
      beamSearch: true,
    });
    expect(res.machine).toBe('beam-saw');
    expect(res.boards.every((board) => board.cuts.every((c) => c.stage !== 3))).toBe(true);
    const baseline = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    expect(res.summary.overallUtilization).toBeGreaterThanOrEqual(baseline.summary.overallUtilization - 0.01);
  });

  it('is deterministic', () => {
    const a = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    const b = nestPanelsGuillotine(kitchen18mm, [board18], { machine: 'beam-saw' });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('nests duplicate panel names when row dimensions differ', () => {
    const board = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 3.2 };
    const res = nestPanelsGuillotine(
      [
        row({ panel: 'Shelf', width: 400, length: 300, copies: 2 }),
        row({ panel: 'Shelf', width: 964, length: 542, copies: 2 }),
      ],
      [board],
      { stockTrim: 5 },
    );
    expect(res.summary.unplacedPanelCount).toBe(0);
    expect(res.summary.placedRectCount).toBe(4);
  });
});
