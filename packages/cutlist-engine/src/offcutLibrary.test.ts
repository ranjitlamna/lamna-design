import { describe, expect, it } from 'vitest';
import { cutlistRowKey, nestPanelId } from './cutlistRowKey.js';
import { claimOffcut, remainingRowsAfterPlaced } from './offcutLibrary.js';
import type { CutlistRow } from './types.js';
import type { PlacedRect } from './nesting.js';

function row(over: Partial<CutlistRow> = {}): CutlistRow {
  return {
    panel: 'Side',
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
  };
}

describe('claimOffcut', () => {
  it('allocates a remnant once', () => {
    const used = new Set<string>();
    expect(claimOffcut(used, 'rem-1').ok).toBe(true);
    const again = claimOffcut(used, 'rem-1');
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.reason).toContain('already allocated');
  });
});

describe('remainingRowsAfterPlaced', () => {
  it('matches duplicate panel names by row dimensions', () => {
    const small = row({ panel: 'Shelf', width: 400, length: 300, copies: 2 });
    const large = row({ panel: 'Shelf', width: 964, length: 542, copies: 2 });
    const placed: PlacedRect[] = [
      {
        panelId: nestPanelId(small, 0),
        panel: 'Shelf',
        x: 0,
        y: 0,
        w: 300,
        h: 400,
        rotated: true,
      },
      {
        panelId: nestPanelId(small, 1),
        panel: 'Shelf',
        x: 310,
        y: 0,
        w: 300,
        h: 400,
        rotated: true,
      },
    ];

    const left = remainingRowsAfterPlaced([small, large], placed);
    expect(left).toEqual([large]);
    expect(left[0]?.width).toBe(964);
  });

  it('uses cutlistRowKey for stable identity', () => {
    const a = row({ panel: 'A', width: 100, length: 200, copies: 1 });
    expect(cutlistRowKey(a)).toBe('A|200|100|18|PLY-18');
    expect(nestPanelId(a, 0)).toContain('::0');
  });
});
