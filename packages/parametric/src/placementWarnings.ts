import type { Module, ModuleStyle } from '@lamna/types';

export type DoorStyleOption = ModuleStyle['doorStyle'] | undefined;

function footprint(
  m: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>
): { x: number; y: number; w: number; d: number } {
  const rot = ((Math.round((m.orientation ?? 0) / 90) % 2) + 2) % 2;
  const w = rot === 1 ? m.depth : m.width;
  const d = rot === 1 ? m.width : m.depth;
  return { x: m.x, y: m.y, w, d };
}

function gapAlongX(
  a: { x: number; y: number; w: number; d: number },
  b: { x: number; y: number; w: number; d: number }
): number | null {
  if (a.y + a.d <= b.y || b.y + b.d <= a.y) return null;
  if (a.x + a.w <= b.x) return b.x - (a.x + a.w);
  if (b.x + b.w <= a.x) return a.x - (b.x + b.w);
  return null;
}

function gapAlongY(
  a: { x: number; y: number; w: number; d: number },
  b: { x: number; y: number; w: number; d: number }
): number | null {
  if (a.x + a.w <= b.x || b.x + b.w <= a.x) return null;
  if (a.y + a.d <= b.y) return b.y - (a.y + a.d);
  if (b.y + b.d <= a.y) return a.y - (b.y + b.d);
  return null;
}

function isSwing(style: DoorStyleOption): boolean {
  return Boolean(style && style !== 'open');
}

/**
 * T-W7a — flag when two swing-door cabinets sit side-by-side with less than
 * `minClearanceMm` between carcass fronts (hinge swing arc heuristic).
 */
export function computeAdjacentSwingDoorWarnings(
  candidate: Pick<Module, 'id' | 'x' | 'y' | 'width' | 'depth' | 'orientation'>,
  candidateDoorStyle: DoorStyleOption,
  others: Array<Pick<Module, 'id' | 'x' | 'y' | 'width' | 'depth' | 'orientation'>>,
  doorStyleByModuleId: Record<string, DoorStyleOption> | undefined,
  minClearanceMm = 450
): string[] {
  if (!isSwing(candidateDoorStyle)) return [];
  const a = footprint(candidate);
  const warnings: string[] = [];
  for (const o of others) {
    const style = doorStyleByModuleId?.[o.id];
    if (!isSwing(style)) continue;
    const b = footprint(o);
    const gx = gapAlongX(a, b);
    const gy = gapAlongY(a, b);
    const g = gx != null ? gx : gy != null ? gy : null;
    if (g != null && g >= 0 && g < minClearanceMm) {
      warnings.push('adjacent-swing-door');
      break;
    }
  }
  return warnings;
}
