import type { SnapKind, SnapResult } from '@lamna/parametric';

/** Modes for `S` / `Tab`: 0 = all snaps on, 1…N = only that kind (+ grid backstop). */
export const SNAP_CYCLE_ORDER: SnapKind[] = [
  'endpoint',
  'midpoint',
  'intersection',
  'perpendicular',
  'parallel',
  'angle',
  'extension',
  'grid',
];

export const SNAP_CYCLE_MODE_COUNT = SNAP_CYCLE_ORDER.length + 1;

/**
 * Returns `enabled` overrides for {@link snap} from `@lamna/parametric`, or
 * `undefined` when mode 0 (all kinds on).
 */
export function snapEnabledForMode(modeIndex: number): Partial<Record<SnapKind, boolean>> | undefined {
  const n = ((modeIndex % SNAP_CYCLE_MODE_COUNT) + SNAP_CYCLE_MODE_COUNT) % SNAP_CYCLE_MODE_COUNT;
  if (n === 0) return undefined;
  const focus = SNAP_CYCLE_ORDER[n - 1];
  if (!focus) return undefined;
  const off: Partial<Record<SnapKind, boolean>> = {
    free: true,
    grid: false,
    endpoint: false,
    midpoint: false,
    intersection: false,
    perpendicular: false,
    parallel: false,
    angle: false,
    extension: false,
  };
  off[focus] = true;
  if (focus !== 'grid') off.grid = true;
  return off;
}

/** Text + badge payload for {@link MeasurementHUD} + {@link PlanSnapChip}. */
export function snapHudFromResult(d: SnapResult): {
  snap: string;
  snapBadge: { x: number; y: number; kind: string } | null;
} {
  if (d.kind === 'free') return { snap: 'Free', snapBadge: null };
  const { glyph, label } = snapKindDisplay(d.kind);
  return {
    snap: `${glyph} ${label}`,
    snapBadge: { x: d.point.x, y: d.point.y, kind: d.kind },
  };
}

/** HUD + on-canvas chip copy (BI-D4). */
export function snapKindDisplay(kind: SnapKind): { glyph: string; label: string } {
  switch (kind) {
    case 'endpoint':
      return { glyph: '●', label: 'Endpoint' };
    case 'midpoint':
      return { glyph: '◆', label: 'Midpoint' };
    case 'perpendicular':
      return { glyph: '⟂', label: 'Perp' };
    case 'parallel':
      return { glyph: '∥', label: 'Parallel' };
    case 'extension':
      return { glyph: '↧', label: 'Extension' };
    case 'grid':
      return { glyph: '#', label: 'Grid' };
    case 'intersection':
      return { glyph: '✛', label: 'Wall corner' };
    case 'angle':
      return { glyph: '∡', label: 'Angle lock' };
    case 'free':
      return { glyph: '·', label: 'Free' };
    default:
      return { glyph: '?', label: String(kind) };
  }
}
