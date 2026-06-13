import type { Module } from '@lamna/types';

/** Plan / placement band — upper-band modules share wall X with base but not footprint overlap. */
export type PlanElevationBand = 'floor' | 'upper';

export function planElevationBand(moduleType: Module['type'] | undefined): PlanElevationBand {
  if (moduleType === 'wall') return 'upper';
  return 'floor';
}

/** Dashed inset on plan view so wall runs don't visually stack on base (mm). */
export const UPPER_BAND_PLAN_INSET_MM = 80;
