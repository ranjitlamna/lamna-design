import { describe, expect, it } from 'vitest';
import { sharedHistoryPatch } from './sharedHistory';

describe('rebasing local history on shared changes', () => {
  it('keeps independent edits to the same cabinet and a sibling deleted locally', () => {
    const cabinet = { id: 'a', width: 600, doors: 2 };
    const patch = sharedHistoryPatch([cabinet], [{ ...cabinet, width: 550 }])!;
    expect(patch([{ ...cabinet, doors: 1 }, { id: 'other' }])).toEqual([
      { ...cabinet, width: 550, doors: 1 }, { id: 'other' },
    ]);
  });
  it('preserves remote insertion, removal and ordering across a local undo', () => {
    const patch = sharedHistoryPatch([{ id: 'a' }, { id: 'b' }], [{ id: 'c' }, { id: 'b' }])!;
    expect(patch([{ id: 'a' }, { id: 'b', doors: 2 }])).toEqual([{ id: 'c' }, { id: 'b', doors: 2 }]);
  });
  it('retains an added cabinet when a peer has since edited it', () => {
    const patch = sharedHistoryPatch([{ id: 'a', width: 600 }], [{ id: 'a', width: 550 }])!;
    expect(patch([])).toEqual([{ id: 'a', width: 550 }]);
  });
  it('keeps removed peer fields absent and treats polygon rings as ordered', () => {
    const patch = sharedHistoryPatch({ outline: [{ x: 1 }], heading: 90 }, { outline: [{ x: 4 }] })!;
    expect(patch({ outline: [{ x: 2 }], heading: 60, finish: 'oak' })).toEqual({ outline: [{ x: 4 }], finish: 'oak' });
  });
});
