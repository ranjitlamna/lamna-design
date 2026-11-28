import { describe, expect, it } from 'vitest';
import type { Wall } from '@lamna/types';
import { centrelineForInsideFace, rectangleLockTargets } from './surveyBasis.js';

const rect = (): Wall[] => [
  { id: 'A', start: { x: 0, y: 0 }, end: { x: 3600, y: 0 }, thickness: 150, height: 2700 },
  { id: 'B', start: { x: 3600, y: 0 }, end: { x: 3600, y: 3000 }, thickness: 150, height: 2700 },
  { id: 'C', start: { x: 3600, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 150, height: 2700 },
  { id: 'D', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 150, height: 2700 },
];

describe('finished clear size', () => {
  it('turns a 3600 × 3000 clear room into 3750 × 3150 centrelines', () => {
    expect(centrelineForInsideFace(3600, 150)).toBe(3750);
    expect(centrelineForInsideFace(3000, 150)).toBe(3150);
    const insideW = 3750 - 150;
    const insideD = 3150 - 150;
    expect((insideW * insideD) / 1e6).toBeCloseTo(10.8, 5);
  });

  it('finds the axis walls of a rectangle', () => {
    const locks = rectangleLockTargets(rect());
    expect(locks?.widthWallId).toBe('A');
    expect(locks?.depthWallId).toBe('B');
    expect(locks?.axisWidth).toBe(3600);
    expect(Math.round((locks?.axisWidth ?? 0) - (locks?.widthThickness ?? 0))).toBe(3450);
  });
});
