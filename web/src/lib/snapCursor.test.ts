import { describe, expect, it } from 'vitest';
import { PLAN_SNAP_CHIP_OFFSET_MM } from '../components/floor-plan/SnapBadge';

describe('PlanSnapChip offset', () => {
  it('places inference badge nearer the snap point than legacy offset', () => {
    expect(PLAN_SNAP_CHIP_OFFSET_MM).toBeLessThan(380);
    expect(PLAN_SNAP_CHIP_OFFSET_MM).toBeGreaterThan(80);
  });
});
