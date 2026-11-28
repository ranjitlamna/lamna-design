import { describe, expect, it } from 'vitest';
import { planSawStrips, sawLayoutError } from './guillotineCutPlan.js';
import { boardPatternKey } from './stackedBoards.js';

const board = { length: 80, width: 40, material: 'Test ply', thick: 18, kerf: 4 };
const part = (id: string, x: number) => ({ panelId: id, panel: id, x, y: 0, cutLengthMm: 38,
  cutWidthMm: 40, w: 42, h: 44, rotated: false });
const pieces = [part('L1', 0), part('L2', 42)];
const layout = () => ({ board, placed: pieces, ...planSawStrips(board, pieces, 'beam-saw') });

describe('stock replay', () => {
  it('can release both blanks on the same centreline', () => {
    const out = layout();
    expect(out.cuts).toMatchObject([{ positionMm: 40, startMm: 0, lengthMm: 40, releasesPanelIds: ['L1', 'L2'] }]);
    expect(sawLayoutError(out, 'beam-saw')).toBeUndefined();
  });
  it('rejects a kerf nick even when its centreline falls in the gap', () => {
    const out = layout(); out.cuts[0]!.positionMm += 0.125;
    expect(sawLayoutError(out, 'panel-saw')).toMatch(/blade enters/);
  });
  it('rejects a partial stroke, missing physical dimensions, and overlapping copies', () => {
    const out = layout(); out.cuts[0]!.lengthMm -= 1;
    expect(sawLayoutError(out, 'beam-saw')).toMatch(/span/);
    expect(sawLayoutError({ ...layout(), placed: [{ ...pieces[0], cutLengthMm: undefined }] }, 'beam-saw')).toMatch(/dimensions/);
    expect(sawLayoutError({ ...layout(), placed: [part('one',0), part('two',0)] }, 'beam-saw')).toMatch(/overlap/);
  });
  it('permits pickup only when the blank already equals the stock', () => {
    expect(sawLayoutError({ board, cuts: [], placed: [{ ...pieces[0], cutLengthMm: 80 }] }, 'beam-saw')).toBeUndefined();
    expect(sawLayoutError({ board, cuts: [], placed: [pieces[0]] }, 'beam-saw')).toMatch(/cannot be removed/);
  });
  it('keeps distinct stock, blade origins, and fractional positions out of the same stack', () => {
    const pattern = layout(), cut = pattern.cuts[0]!;
    for (const other of [{ ...pattern, board: { ...board, material: 'Other ply' } },
      { ...pattern, cuts: [{ ...cut, startMm: 1 }] }, { ...pattern, cuts: [{ ...cut, positionMm: 40.25 }] }]) {
      expect(boardPatternKey(other)).not.toBe(boardPatternKey(pattern));
    }
  });
});
