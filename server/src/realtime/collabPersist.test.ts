import { describe, expect, it } from 'vitest';
import { COLLAB_PERSIST_DEBOUNCE_MS, collabPersistDelayMs } from './collabPersist.js';

describe('collab persist', () => {
  it('waits 250 ms while a peer is connected and flushes when the tab is gone', () => {
    expect(collabPersistDelayMs(2)).toBe(COLLAB_PERSIST_DEBOUNCE_MS);
    expect(collabPersistDelayMs(0)).toBe(0);
  });
});
