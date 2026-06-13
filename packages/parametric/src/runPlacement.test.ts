import { describe, expect, it } from 'vitest';
import { computeRunPlacement, gapsAreEqual } from './runPlacement.js';

describe('computeRunPlacement', () => {
  it('3600mm wall → 3 equal 600mm bases with equal gaps (corner flush)', () => {
    const r = computeRunPlacement({
      spanLengthMm: 3600,
      moduleWidthsMm: [600, 600, 600],
      cornerFlush: true,
    });
    expect(r.gapMm).toBe(900);
    expect(r.offsetsMm).toEqual([0, 1500, 3000]);
    expect(r.remainderMm).toBe(0);
    expect(gapsAreEqual(r.offsetsMm, [600, 600, 600])).toBe(true);
  });

  it('respects end inset when corner flush', () => {
    const r = computeRunPlacement({
      spanLengthMm: 3600,
      moduleWidthsMm: [600, 600, 600],
      endInsetMm: 100,
      cornerFlush: true,
    });
    expect(r.gapMm).toBe(800);
    expect(r.offsetsMm).toEqual([100, 1500, 2900]);
  });

  it('includes end gaps when cornerFlush is false', () => {
    const r = computeRunPlacement({
      spanLengthMm: 3600,
      moduleWidthsMm: [600, 600, 600],
      cornerFlush: false,
    });
    expect(r.gapMm).toBe(450);
    expect(r.offsetsMm).toEqual([450, 1500, 2550]);
  });

  it('single module centers in span when corner flush with inset', () => {
    const r = computeRunPlacement({
      spanLengthMm: 3600,
      moduleWidthsMm: [600],
      endInsetMm: 0,
      cornerFlush: true,
    });
    expect(r.offsetsMm).toEqual([0]);
    expect(r.gapMm).toBe(0);
    expect(r.remainderMm).toBe(3000);
  });
});
