/** Kitchen/wardrobe cabinet dimension snap grid (System-32 body increment). */
export const KW_SNAP_MM = 32;

export const MODULE_DIM_MIN_MM = 50;
export const MODULE_DIM_MAX_MM = 6000;

/** Snap a dimension to the nearest KW increment (default 32 mm). */
export function snapKwMm(value: number, increment = KW_SNAP_MM): number {
  if (!Number.isFinite(value) || increment <= 0) return value;
  return Math.round(value / increment) * increment;
}

/** Clamp then snap; returns null when out of hard bounds. */
export function clampSnapKwMm(
  value: number,
  opts: { min?: number; max?: number; increment?: number } = {}
): number | null {
  const min = opts.min ?? MODULE_DIM_MIN_MM;
  const max = opts.max ?? MODULE_DIM_MAX_MM;
  const snapped = snapKwMm(value, opts.increment ?? KW_SNAP_MM);
  if (snapped < min || snapped > max) return null;
  return snapped;
}
