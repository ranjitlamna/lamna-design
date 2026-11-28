import { describe, expect, it } from 'vitest';
import { dispositionUpdate } from './factory-disposition.js';

describe('dispositionUpdate', () => {
  it('keeps the issued pin when the factory keeps 614 mm', () => {
    const next = dispositionUpdate({
      disposition: 'keep-issued',
      pinnedRevision: 8101,
      liveRevision: 8102,
      notes: 'shop note',
    });
    expect(next.pinnedDesignRevision).toBe(8101);
    expect(next.notes).toMatch(/keep issued r8101/);
    expect(next.notes).toMatch(/8102/);
    expect(next.notes).toMatch(/not deleted/);
    expect(next.notes).toMatch(/shop note/);
  });

  it('moves the pin to the live revision and says the issued panels stay', () => {
    const next = dispositionUpdate({
      disposition: 'accept-live',
      pinnedRevision: 8101,
      liveRevision: 8102,
      notes: null,
    });
    expect(next.pinnedDesignRevision).toBe(8102);
    expect(next.notes).toMatch(/accept live r8102/);
    expect(next.notes).toMatch(/stay in Plus/);
  });
});
