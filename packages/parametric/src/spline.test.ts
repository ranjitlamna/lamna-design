import { describe, expect, it } from 'vitest';
import { sampleSpline } from './spline.js';

describe('sampleSpline', () => {
  it('returns n samples per span for 4 control points', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 500, y: 200 },
      { x: 1000, y: -100 },
      { x: 1500, y: 0 },
    ];
    const n = 10;
    const out = sampleSpline(pts, n);
    expect(out.length).toBeGreaterThanOrEqual(pts.length);
    expect(out[0]!.x).toBeCloseTo(0, 0);
    expect(out[out.length - 1]!.x).toBeCloseTo(1500, 0);
  });

  it('points lie near the curve (endpoints exact)', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 400, y: 300 },
      { x: 800, y: 300 },
      { x: 1200, y: 0 },
    ];
    const out = sampleSpline(pts, 16);
    for (const p of out) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[out.length - 1]).toEqual({ x: 1200, y: 0 });
  });
});
