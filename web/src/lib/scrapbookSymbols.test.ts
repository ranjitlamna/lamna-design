import { describe, expect, it } from 'vitest';
import { importScrapbookLibrary, SCRAPBOOK_SYMBOL_KINDS } from './scrapbookSymbols';

describe('scrapbookSymbols import', () => {
  it('imports valid symbol kinds from JSON array', () => {
    const raw = [{ kind: 'north-arrow', x: 10, y: 20, rotationDeg: 0, scale: 1 }];
    const out = importScrapbookLibrary(raw);
    expect(out).toHaveLength(1);
    expect(out[0]?.kind).toBe('north-arrow');
  });

  it('filters unknown kinds', () => {
    const out = importScrapbookLibrary([{ kind: 'invalid', x: 0, y: 0 }]);
    expect(out).toHaveLength(0);
    expect(SCRAPBOOK_SYMBOL_KINDS.length).toBeGreaterThanOrEqual(16);
  });
});
