import { describe, expect, it } from 'vitest';
import { computeAdjacentSwingDoorWarnings } from './placementWarnings.js';

describe('computeAdjacentSwingDoorWarnings', () => {
  it('flags tight side-by-side swing doors', () => {
    const w = computeAdjacentSwingDoorWarnings(
      { id: 'n', x: 0, y: 0, width: 600, depth: 580, orientation: 0 },
      'slab',
      [{ id: 'a', x: 610, y: 0, width: 600, depth: 580, orientation: 0 }],
      { a: 'shaker' },
      450
    );
    expect(w).toContain('adjacent-swing-door');
  });

  it('ignores open fronts', () => {
    const w = computeAdjacentSwingDoorWarnings(
      { id: 'n', x: 0, y: 0, width: 600, depth: 580, orientation: 0 },
      'open',
      [{ id: 'a', x: 610, y: 0, width: 600, depth: 580, orientation: 0 }],
      { a: 'slab' },
      450
    );
    expect(w).toHaveLength(0);
  });
});
