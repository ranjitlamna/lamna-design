import { describe, expect, it } from 'vitest';
import { nestPanelsGuillotine } from './guillotineNesting.js';
import type { CutlistRow } from './types.js';
import type { BoardSpec } from './nesting.js';

const board1220: BoardSpec = {
  material: 'AB LAM',
  thick: 8,
  width: 1220,
  length: 2440,
  kerf: 3.2,
};

function row(partial: Partial<CutlistRow> & Pick<CutlistRow, 'panel' | 'width' | 'length'>): CutlistRow {
  return {
    material: 'AB LAM',
    thick: 8,
    copies: 1,
    f: '0',
    b: '0',
    l: '0',
    r: '0',
    grain: 'none',
    ...partial,
  };
}

/** Mixed wardrobe backs + storage backs (user-reported yield case). */
const mixedBackPanels: CutlistRow[] = [
  row({ panel: 'Wardrobe back 1', width: 886, length: 2214, copies: 1 }),
  row({ panel: 'Wardrobe back 2', width: 886, length: 2214, copies: 1 }),
  row({ panel: 'Wardrobe back 3', width: 886, length: 2214, copies: 1 }),
  row({ panel: 'Storage back wide', width: 574, length: 574, copies: 1 }),
  row({ panel: 'Storage back tall', width: 274, length: 1474, copies: 1 }),
  row({ panel: 'Storage back mid', width: 274, length: 1024, copies: 1 }),
];

function panelArea(p: { w: number; h: number }) {
  return p.w * p.h;
}

describe('panel-saw low-waste anchor-fill', () => {
  it('places narrow backs into guillotine strips beside large wardrobe backs', () => {
    const res = nestPanelsGuillotine(mixedBackPanels, [board1220], {
      machine: 'panel-saw',
      packingStrategy: 'low-waste',
      stockTrim: 5,
      rotation: true,
    });

    expect(res.unplaced).toHaveLength(0);
    expect(res.boards).toHaveLength(4);

    const largeArea = 886 * 2214;
    const narrowMaxArea = 274 * 1474;

    let sheetsWithLargeAndNarrow = 0;
    let stripOnlySheetCount = 0;

    for (const board of res.boards) {
      const areas = board.placed.map((p) => panelArea({ w: p.w, h: p.h }));
      const hasLarge = areas.some((a) => a >= largeArea * 0.95);
      const hasNarrow = areas.some((a) => a <= narrowMaxArea * 1.05 && a >= 274 * 1024 * 0.95);
      if (hasLarge && hasNarrow) sheetsWithLargeAndNarrow += 1;
      if (!hasLarge && board.placed.length >= 2) stripOnlySheetCount += 1;
    }

    expect(sheetsWithLargeAndNarrow).toBeGreaterThanOrEqual(2);
    expect(stripOnlySheetCount).toBeLessThanOrEqual(1);
  });

  it('does not change beam-saw low-waste strip behaviour for the same fixture', () => {
    const panel = nestPanelsGuillotine(mixedBackPanels, [board1220], {
      machine: 'panel-saw',
      packingStrategy: 'low-waste',
      stockTrim: 5,
      rotation: true,
    });
    const beam = nestPanelsGuillotine(mixedBackPanels, [board1220], {
      machine: 'beam-saw',
      packingStrategy: 'low-waste',
      stockTrim: 5,
      rotation: true,
    });

    expect(panel.unplaced).toHaveLength(0);
    expect(beam.unplaced).toHaveLength(0);
    expect(panel.summary.sheetCount).toBe(4);
    expect(beam.summary.sheetCount).toBe(4);
  });
});
