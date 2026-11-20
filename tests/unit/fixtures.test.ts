import { describe, expect, it } from 'vitest';
import { FIXTURE_CATALOG, asFloorsLayout } from '../../fixtures/index';
import { designSummaryCounts, stableDesignStateHash } from '../../web/src/qa/stateHash';

describe('project fixtures', () => {
  it('catalog has all named scenarios', () => {
    for (const key of [
      'empty-room',
      'apartment-1bhk',
      'apartment-2bhk',
      'modular-kitchen',
      'wardrobe',
      'living-room-complex',
    ]) {
      expect(FIXTURE_CATALOG[key]).toBeDefined();
    }
  });

  it('twin floors layout preserves hash semantics for module count', () => {
    const kitchen = FIXTURE_CATALOG['modular-kitchen']!;
    const twin = asFloorsLayout(kitchen);
    expect(twin.rooms).toHaveLength(0);
    expect(twin.floors?.[0]?.rooms.length).toBeGreaterThan(0);
    const a = stableDesignStateHash(kitchen);
    const b = stableDesignStateHash(twin);
    expect(a).not.toBe(b);
  });

  it('twin floors layout matches geometry counts (R-10)', () => {
    const kitchen = FIXTURE_CATALOG['modular-kitchen']!;
    const twin = asFloorsLayout(kitchen);
    const top = designSummaryCounts(kitchen);
    const floored = designSummaryCounts(twin);
    expect(floored.modules).toBe(top.modules);
    expect(floored.walls).toBe(top.walls);
    expect(floored.rooms).toBe(top.rooms);
    expect(floored.openings).toBe(top.openings);
  });
});
