import { describe, expect, it } from 'vitest';
import { computeAdjacentSwingDoorWarnings, computeOutsideRoomWarnings, moduleFootprintInsidePolygon, operatingFitIssues } from './placementWarnings.js';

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

describe('operatingFitIssues', () => {
  it('uses the pinned cavity minimum, back construction and selected runner', () => {
    const cabinet = { id: 'base', width: 800, depth: 530, drawers: 2, backOffsetMm: 12, backThickMm: 8 };
    const ref = { catalogItemId: 'lp:hardware:91:501', hardwareSku: 'RUN-500', role: 'runner',
      hardwareVariant: { typeId: 91, sizeId: 501, name: 'Runner', sizeLabel: 'Full extension',
        nominalSizeMm: 500, requiresMinSpaceMm: 520, sheets: [] } };
    const issue = (depth: number) => operatingFitIssues({ ...cabinet, depth, catalogAccessoryRefs: [ref] });
    expect(issue(530)[0]?.message).toContain('520 mm of clear drawer depth, with 510 mm available');
    expect(issue(540)).toEqual([]);
    expect(operatingFitIssues({ ...cabinet, depth: 460, catalogAccessoryRefs: [{ catalogItemId: 'hw-tandem-450' }] })[0]?.message).toContain('440 mm available');
  });

  it('flags a shallow drawer, a narrow corner, and a long shelf', () => {
    expect(operatingFitIssues({ id: 'd', type: 'base', width: 600, depth: 400, drawers: 1 }).map((i) => i.code)).toContain(
      'drawer-back',
    );
    expect(
      operatingFitIssues({ id: 'corner-1', type: 'base', width: 600, depth: 600, catalogItemId: 'corner' }).map((i) => i.code),
    ).toContain('corner-access');
    expect(
      operatingFitIssues({ id: 'w', type: 'wardrobe', width: 2400, depth: 600, height: 2700, shelves: 4 }).map((i) => i.code),
    ).toContain('shelf-span');
  });

  it('accepts a 580 mm drawer base', () => {
    expect(operatingFitIssues({ id: 'b', type: 'base', width: 600, depth: 580, drawers: 1 })).toEqual([]);
  });
});
