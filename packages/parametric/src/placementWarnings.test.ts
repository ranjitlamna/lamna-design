import { describe, expect, it } from 'vitest';
import { computeAdjacentSwingDoorWarnings, computeOutsideRoomWarnings, moduleFootprintInsidePolygon } from './placementWarnings.js';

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

describe('computeOutsideRoomWarnings', () => {
  const rect: { x: number; y: number }[] = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 3000 },
    { x: 0, y: 3000 },
  ];

  it('returns empty when all corners inside', () => {
    const w = computeOutsideRoomWarnings(
      { x: 400, y: 400, width: 600, depth: 580, orientation: 0 },
      rect
    );
    expect(w).toHaveLength(0);
  });

  it('flags when a corner exits the polygon', () => {
    const w = computeOutsideRoomWarnings(
      { x: 3600, y: 2600, width: 600, depth: 580, orientation: 0 },
      rect
    );
    expect(w).toContain('outside-room');
  });

  it('moduleFootprintInsidePolygon matches warnings', () => {
    const inside = { x: 400, y: 400, width: 600, depth: 580, orientation: 0 };
    expect(moduleFootprintInsidePolygon(inside, rect)).toBe(true);
    expect(computeOutsideRoomWarnings(inside, rect)).toHaveLength(0);
  });
});
