import { describe, expect, it } from 'vitest';
import { wallLength, wallPointAtDistance } from './arcs.js';
import type { Wall } from '@lamna/types';

describe('wallPointAtDistance', () => {
  it('linearly interpolates straight walls', () => {
    const w: Wall = {
      id: 'w1',
      start: { x: 0, y: 0 },
      end: { x: 1000, y: 0 },
      height: 2700,
      thickness: 100,
    };
    expect(wallLength(w)).toBeCloseTo(1000);
    const mid = wallPointAtDistance(w, 500);
    expect(mid.x).toBeCloseTo(500);
    expect(mid.y).toBeCloseTo(0);
    expect(mid.tangent).toBeCloseTo(0);
  });

  it('tracks an arc wall midpoint between chord endpoints', () => {
    const w: Wall = {
      id: 'arc1',
      start: { x: 0, y: 0 },
      end: { x: 2000, y: 0 },
      height: 2700,
      thickness: 100,
      shape: 'arc',
      arc: { bulge: 400 },
    };
    const L = wallLength(w);
    expect(L).toBeGreaterThan(2000);
    const mid = wallPointAtDistance(w, L / 2);
    // Sagitta = bulge = 400, so the apex sits ~400 mm off the chord.
    expect(Math.abs(mid.y)).toBeCloseTo(400, 0);
    // Tangent at the apex is parallel to the chord (±X).
    expect(Math.abs(Math.sin(mid.tangent))).toBeLessThan(1e-6);
  });

  it('returns endpoints at d=0 and d=L', () => {
    const w: Wall = {
      id: 'arc2',
      start: { x: 0, y: 0 },
      end: { x: 1500, y: 200 },
      height: 2700,
      thickness: 100,
      shape: 'arc',
      arc: { bulge: 250 },
    };
    const L = wallLength(w);
    const a = wallPointAtDistance(w, 0);
    const b = wallPointAtDistance(w, L);
    expect(a.x).toBeCloseTo(0);
    expect(a.y).toBeCloseTo(0);
    expect(b.x).toBeCloseTo(1500);
    expect(b.y).toBeCloseTo(200);
  });
});
