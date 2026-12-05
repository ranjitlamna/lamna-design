import { describe, expect, it } from 'vitest';
import { readIesPhotometry, typeCIntensitySampler } from './iesPhotometry';
import wallWash from '../assets/photometry/E811L6035H2.ies?raw';
import { DOWNWARD_GLOBE_IES } from '@lamna/parametric';

describe('Type C beam guides', () => {
  it('loads the downward globe and favours the working surface over the ceiling', () => {
    const sample = typeCIntensitySampler(readIesPhotometry(DOWNWARD_GLOBE_IES)!)!;
    expect(sample(0, 0)).toBe(1);
    expect(sample(60, 137)).toBeCloseTo(46.4 / 54.6);
    expect(sample(120, 137)).toBeCloseTo(15.9 / 54.6);
    expect(sample(180, 0)).toBe(0);
  });
  it('preserves the measured opposite-plane intensities of the ELCO wall wash', () => {
    const profile = readIesPhotometry(wallWash)!;
    expect(profile.horizontalAngles).toHaveLength(17);
    expect(profile.verticalAngles).toHaveLength(37);
    const sample = typeCIntensitySampler(profile)!;
    expect(sample(50, 0) / sample(50, 180)).toBeCloseTo(196 / 24, 6);
  });
  it('keeps the horizontal planes and normalizes without averaging away an asymmetric beam', () => {
    const source = [
      'IESNA:LM-63-2002', 'TILT=NONE', '1 -1 1 3 3 1 2 0 0 0', '1 1 10',
      '0 45 90', '0 90 180', '10 100 0', '10 60 0', '10 20 0',
    ].join('\n');
    const profile = readIesPhotometry(source)!;
    const sample = typeCIntensitySampler(profile)!;
    expect(sample(45, 0)).toBe(1);
    expect(sample(45, 180)).toBe(.2);
    expect(sample(45, 270)).toBe(.6);
    expect(sample(22.5, 45)).toBeCloseTo(.45);
    expect(sample(100, 0)).toBe(0);
    expect(readIesPhotometry(source.slice(0, -2))).toBeNull();
  });
});
