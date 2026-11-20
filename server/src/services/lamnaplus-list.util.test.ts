import { describe, expect, it } from 'vitest';
import { pickLpArray } from './lamnaplus-list.util.js';

describe('pickLpArray', () => {
  it('reads Plus dashboard { projects }', () => {
    expect(pickLpArray({ projects: [{ id: 7, name: 'Kitchen' }], pagination: { total: 1 } })).toEqual([
      { id: 7, name: 'Kitchen' },
    ]);
  });

  it('prefers data, then items, then projects', () => {
    expect(pickLpArray({ data: [1], items: [2], projects: [3] })).toEqual([1]);
    expect(pickLpArray({ items: [2], projects: [3] })).toEqual([2]);
    expect(pickLpArray([{ id: 1 }])).toEqual([{ id: 1 }]);
    expect(pickLpArray({})).toEqual([]);
  });
});
