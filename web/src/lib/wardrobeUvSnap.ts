/** TASK-WARDROBE-UI — snap shutter-plane offsets (mm). */
export function snapWardrobeOffsetMm(n: number, stepMm = 32): number {
  const s = stepMm > 0 ? stepMm : 32;
  return Math.max(0, Math.round(n / s) * s);
}
