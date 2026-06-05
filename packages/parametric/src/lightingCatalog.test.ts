import { describe, expect, it } from 'vitest';
import { LIGHTING_CATALOG } from './lightingCatalog.js';

describe('lightingCatalog', () => {
  it('ships at least 30 catalog fixtures (BI-W2)', () => {
    expect(LIGHTING_CATALOG.length).toBeGreaterThanOrEqual(30);
  });
});
