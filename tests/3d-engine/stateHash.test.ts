import { describe, expect, it } from 'vitest';
import { EMPTY_ROOM_STATE } from '../../fixtures/empty-room';
import { designSummaryCounts, stableDesignStateHash } from '../../web/src/qa/stateHash';

describe('QA state hash', () => {
  it('is stable for the same normalized state', () => {
    const a = stableDesignStateHash(EMPTY_ROOM_STATE);
    const b = stableDesignStateHash(structuredClone(EMPTY_ROOM_STATE));
    expect(a).toBe(b);
  });

  it('counts rooms in empty fixture', () => {
    const c = designSummaryCounts(EMPTY_ROOM_STATE);
    expect(c.rooms).toBe(1);
    expect(c.modules).toBe(0);
  });
});
