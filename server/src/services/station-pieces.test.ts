import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { stationMarkTarget, stationPieces, stationProgress } from './station-pieces.js';

const row: CutlistRow = { panel: 'Shelf', copies: 2, length: 700, width: 350, thick: 18,
  material: 'BWR', f: '', b: '', l: '', r: '', info: '', moduleId: 'pantry' };
const pieces = stationPieces([row, { ...row, moduleId: 'wardrobe', copies: 1, qty: 2 }]);

describe('shop-floor copy acknowledgements', () => {
  it('keeps identical panels from separate cabinets outstanding independently', () => {
    const partial = stationProgress(pieces, ['pantry|Shelf#1', 'pantry|Shelf#2', 'unrelated-key']);
    expect(partial.completed).toBe(2);
    expect(partial.missing).toEqual([pieces[0]!.rowKey]);
    expect(partial.completeGroups).toEqual([]);
    expect(stationMarkTarget(pieces, 'wardrobe|Shelf#2')?.copyKeys).toEqual(['wardrobe|Shelf#2']);
  });
  it('recognizes earlier whole-row acknowledgements without double-counting a later copy', () => {
    const batch = pieces[0]!.rowKey;
    expect(stationMarkTarget(pieces, batch)?.copyKeys).toHaveLength(4);
    expect(stationProgress(pieces, [batch, 'pantry|Shelf#1'])).toMatchObject({ completed: 4, missing: [] });
  });
});
