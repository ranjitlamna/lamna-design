import { describe, expect, it } from 'vitest';
import { WallTreatmentSchema } from '@lamna/types';
import {
  normalizeShapeMask,
  wallFaceOverlayMm,
  wallOverlayLocalRect,
  wallTreatmentIsEmpty,
} from './wallTreatmentMask';

describe('normalizeShapeMask', () => {
  it('defaults to the full wall', () => {
    expect(normalizeShapeMask(undefined)).toEqual({ u0: 0, u1: 1, v0: 0, v1: 1 });
  });

  it('sorts inverted ranges and clamps to 0–1', () => {
    expect(normalizeShapeMask({ u0: 0.8, u1: 0.2, v0: -0.5, v1: 1.4 })).toEqual({
      u0: 0.2,
      u1: 0.8,
      v0: 0,
      v1: 1,
    });
  });
});

describe('wallOverlayLocalRect', () => {
  it('covers the full chord when mask is absent', () => {
    expect(wallOverlayLocalRect(4000, 80)).toEqual({
      x: -2000,
      y: -40,
      width: 4000,
      height: 80,
    });
  });

  it('clips along-wall (u) and stripe height (v)', () => {
    const r = wallOverlayLocalRect(4000, 80, { u0: 0.25, u1: 0.75, v0: 0.25, v1: 0.75 });
    expect(r.x).toBeCloseTo(-1000);
    expect(r.width).toBeCloseTo(2000);
    expect(r.y).toBeCloseTo(-20);
    expect(r.height).toBeCloseTo(40);
  });
});

describe('wallFaceOverlayMm', () => {
  it('maps UV to along-wall millimetres', () => {
    const box = wallFaceOverlayMm(4000, 2700, { u0: 0.25, u1: 0.75, v0: 0.2, v1: 0.8 });
    expect(box.startAlong).toBeCloseTo(1000);
    expect(box.width).toBeCloseTo(2000);
    expect(box.bottom).toBeCloseTo(540);
    expect(box.height).toBeCloseTo(1620);
  });
});

describe('wallTreatmentIsEmpty', () => {
  it('is empty with only a wallId', () => {
    expect(wallTreatmentIsEmpty({ wallId: 'w1' })).toBe(true);
  });

  it('keeps a shape-mask-only treatment', () => {
    expect(
      wallTreatmentIsEmpty({
        wallId: 'w1',
        shapeMask: { u0: 0, u1: 0.5, v0: 0, v1: 1 },
      })
    ).toBe(false);
  });
});

describe('WallTreatmentSchema shapeMask', () => {
  it('accepts a 0–1 UV window', () => {
    const parsed = WallTreatmentSchema.parse({
      wallId: 'w1',
      paintColor: '#aabbcc',
      shapeMask: { u0: 0.25, u1: 0.75, v0: 0, v1: 0.5 },
    });
    expect(parsed.shapeMask).toEqual({ u0: 0.25, u1: 0.75, v0: 0, v1: 0.5 });
  });
});
