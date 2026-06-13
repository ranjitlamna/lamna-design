import { describe, it, expect } from 'vitest';
import { planElevationBand } from './planElevationBand';

describe('planElevationBand', () => {
  it('classifies wall as upper band', () => {
    expect(planElevationBand('wall')).toBe('upper');
  });

  it('classifies base and corner as floor band', () => {
    expect(planElevationBand('base')).toBe('floor');
    expect(planElevationBand('corner')).toBe('floor');
  });
});
