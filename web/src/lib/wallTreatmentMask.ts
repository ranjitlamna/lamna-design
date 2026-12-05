import type { WallTreatment } from '@lamna/types';

export type WallShapeMask = NonNullable<WallTreatment['shapeMask']>;

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export function normalizeShapeMask(mask?: WallShapeMask | null): WallShapeMask {
  if (!mask) return { u0: 0, u1: 1, v0: 0, v1: 1 };
  const u0 = clamp01(Math.min(mask.u0, mask.u1));
  const u1 = clamp01(Math.max(mask.u0, mask.u1));
  const v0 = clamp01(Math.min(mask.v0, mask.v1));
  const v1 = clamp01(Math.max(mask.v0, mask.v1));
  return { u0, u1, v0, v1 };
}

export function wallOverlayLocalRect(
  wallLen: number,
  stripeH: number,
  mask?: WallShapeMask | null
): { x: number; y: number; width: number; height: number } {
  const m = normalizeShapeMask(mask);
  return {
    x: -wallLen / 2 + m.u0 * wallLen,
    y: -stripeH / 2 + m.v0 * stripeH,
    width: (m.u1 - m.u0) * wallLen,
    height: (m.v1 - m.v0) * stripeH,
  };
}

export function wallFaceOverlayMm(
  wallLen: number,
  wallHeight: number,
  mask?: WallShapeMask | null
): { startAlong: number; width: number; bottom: number; height: number } {
  const m = normalizeShapeMask(mask);
  return {
    startAlong: m.u0 * wallLen,
    width: (m.u1 - m.u0) * wallLen,
    bottom: m.v0 * wallHeight,
    height: (m.v1 - m.v0) * wallHeight,
  };
}

export function wallTreatmentIsEmpty(t: WallTreatment): boolean {
  return !t.paintColor && !t.paintSheen && !t.tilePattern && !t.insideLaminate && !t.inside && !t.outside && !t.shapeMask && !t.hidden;
}
