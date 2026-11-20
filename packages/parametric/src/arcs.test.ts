import { describe, expect, it } from 'vitest';
import {
  bulgeFromThreePoints,
  closestPointOnWall,
  signedBulgeFromRadius,
  wallLength,
  wallPointAtDistance,
} from './arcs.js';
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

describe('bulgeFromThreePoints (D5)', () => {
  it('recovers signed sagitta of a known arc apex', () => {
    const bulge = bulgeFromThreePoints({ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 1000, y: 400 });
    expect(bulge).not.toBeNull();
    expect(bulge!).toBeCloseTo(400, 5);
  });

  it('returns null for collinear points', () => {
    expect(bulgeFromThreePoints({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 500, y: 0 })).toBeNull();
  });
});

describe('signedBulgeFromRadius (D5)', () => {
  it('minor-arc sagitta matches R = (c² + 4s²) / 8s', () => {
    const bulge = signedBulgeFromRadius({ x: 0, y: 0 }, { x: 2000, y: 0 }, 1450, { x: 1000, y: 100 });
    expect(bulge).not.toBeNull();
    expect(bulge!).toBeCloseTo(400, 0);
  });

  it('returns null when radius is shorter than half-chord', () => {
    expect(signedBulgeFromRadius({ x: 0, y: 0 }, { x: 2000, y: 0 }, 900, { x: 1000, y: 100 })).toBeNull();
  });
});

describe('closestPointOnWall (D5)', () => {
  it('snaps onto the arc, not the chord', () => {
    const w: Wall = {
      id: 'arc1',
      start: { x: 0, y: 0 },
      end: { x: 2000, y: 0 },
      height: 2700,
      thickness: 100,
      shape: 'arc',
      arc: { bulge: 400 },
    };
    const hit = closestPointOnWall(w, { x: 1000, y: 800 });
    expect(Math.abs(hit.y)).toBeCloseTo(400, 0);
    expect(hit.x).toBeCloseTo(1000, 0);
    expect(hit.offsetAlong).toBeCloseTo(wallLength(w) / 2, 0);
  });
});
