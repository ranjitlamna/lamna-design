/**
 * Exploded assembly view (WS-EXPLODE).
 *
 * Given a module's cutlist rows, return a per-panel placement that walks
 * each panel away from the module centroid along its dominant face normal.
 * Used by:
 *
 *  - the 3D preview "explode" slider (visual debugging / sales theatre);
 *  - the packaging PDF (one assembly per page with annotated panels).
 *
 * The function is geometry-only: it doesn't know about hinges, dowels, or
 * assembly order. That sequencing belongs in `assemblyOrder.ts` (TBD).
 */
import type { CutlistRow, Module } from '@lamna/types';

export interface ExplodedPanel {
  /** Echoes `CutlistRow.panel` for joinery cross-reference. */
  panel: string;
  /** Module-local centre in mm at rest. */
  rest: [number, number, number];
  /** Module-local centre after explosion (rest + offset · factor). */
  exploded: [number, number, number];
  /** Unit normal the panel travels along during the explosion. */
  normal: [number, number, number];
  /** Panel size used by the renderer (length, width, thickness in mm). */
  size: [number, number, number];
  /** Convenience hint for the renderer ("side", "back", "bottom"...). */
  role: PanelRole;
}

export type PanelRole =
  | 'side-L'
  | 'side-R'
  | 'top'
  | 'bottom'
  | 'back'
  | 'front'
  | 'shelf'
  | 'divider'
  | 'drawer-front'
  | 'drawer-side'
  | 'drawer-back'
  | 'drawer-bottom'
  | 'shutter'
  | 'other';

export interface ExplodeOptions {
  /** Multiplier on each panel's natural offset. 0 = rest, 1 = ~module bbox. */
  factor?: number;
  /** Override module bbox; defaults to {width, depth, height} fields. */
  bbox?: { width: number; depth: number; height: number };
}

const ROLE_HINTS: Array<[RegExp, PanelRole]> = [
  [/^side-l/i, 'side-L'],
  [/^side-r/i, 'side-R'],
  [/^side/i, 'side-L'],
  [/^top/i, 'top'],
  [/^bottom|^bot/i, 'bottom'],
  [/^back/i, 'back'],
  [/^front|fp$/i, 'front'],
  [/^shelf/i, 'shelf'],
  [/^div/i, 'divider'],
  [/^drawer.*front/i, 'drawer-front'],
  [/^drawer.*side/i, 'drawer-side'],
  [/^drawer.*back/i, 'drawer-back'],
  [/^drawer.*(bottom|base)/i, 'drawer-bottom'],
  [/^shutter|^door/i, 'shutter'],
  [/^facia|^fascia/i, 'shutter'],
];

function classify(panel: string): PanelRole {
  for (const [re, role] of ROLE_HINTS) if (re.test(panel)) return role;
  return 'other';
}

/**
 * Default offset per role: a unit vector in module-local space pointing
 * away from the module centroid along the panel's natural disassembly
 * direction. Magnitudes are unit; the caller scales by `factor * bbox`.
 */
function defaultNormal(role: PanelRole): [number, number, number] {
  switch (role) {
    case 'side-L':
      return [-1, 0, 0];
    case 'side-R':
      return [1, 0, 0];
    case 'top':
      return [0, 0, 1];
    case 'bottom':
      return [0, 0, -1];
    case 'back':
      return [0, -1, 0];
    case 'front':
    case 'shutter':
    case 'drawer-front':
      return [0, 1, 0];
    case 'shelf':
      return [0, 0, 1];
    case 'divider':
      return [1, 0, 0];
    case 'drawer-side':
      return [1, 0, 0];
    case 'drawer-back':
      return [0, -1, 0];
    case 'drawer-bottom':
      return [0, 0, -1];
    default:
      return [0, 1, 0];
  }
}

/**
 * Naïve rest-position guess from the role + bbox. Production callers
 * should pass real centres derived from the carcass solver, but this
 * default keeps the function pure & testable.
 */
function defaultRest(
  role: PanelRole,
  bbox: { width: number; depth: number; height: number },
  thick: number
): [number, number, number] {
  const hx = bbox.width / 2;
  const hy = bbox.depth / 2;
  const hz = bbox.height / 2;
  const t2 = thick / 2;
  switch (role) {
    case 'side-L':
      return [-hx + t2, 0, 0];
    case 'side-R':
      return [hx - t2, 0, 0];
    case 'top':
      return [0, 0, hz - t2];
    case 'bottom':
      return [0, 0, -hz + t2];
    case 'back':
      return [0, -hy + t2, 0];
    case 'front':
    case 'shutter':
    case 'drawer-front':
      return [0, hy - t2, 0];
    case 'shelf':
      return [0, 0, 0];
    case 'divider':
      return [0, 0, 0];
    default:
      return [0, 0, 0];
  }
}

/**
 * Compute exploded placements for a module's cutlist rows. The output is
 * deterministic and independent of `factor`; callers can re-evaluate at
 * any time to drive a slider.
 */
export function explodeModule(
  module: Pick<Module, 'width' | 'depth' | 'height'>,
  rows: Array<Pick<CutlistRow, 'panel' | 'length' | 'width' | 'thick'>>,
  opts: ExplodeOptions = {}
): ExplodedPanel[] {
  const factor = Math.max(0, opts.factor ?? 0.6);
  const bbox = opts.bbox ?? { width: module.width, depth: module.depth, height: module.height };
  const span = Math.max(bbox.width, bbox.depth, bbox.height);
  return rows.map((r) => {
    const role = classify(r.panel);
    const normal = defaultNormal(role);
    const rest = defaultRest(role, bbox, r.thick);
    const offset: [number, number, number] = [
      normal[0] * span * factor,
      normal[1] * span * factor,
      normal[2] * span * factor,
    ];
    return {
      panel: r.panel,
      rest,
      exploded: [rest[0] + offset[0], rest[1] + offset[1], rest[2] + offset[2]],
      normal,
      size: [r.length, r.width, r.thick],
      role,
    };
  });
}

/**
 * Aggregate helper for the packaging PDF — sums total panel count and
 * the volume occupied by all cut panels (m³). Callers add carton padding
 * separately.
 */
export function packagingMetrics(
  rows: Array<Pick<CutlistRow, 'length' | 'width' | 'thick'> & { copies?: number }>
): {
  panelCount: number;
  volumeM3: number;
  totalAreaSqm: number;
} {
  let panels = 0;
  let vol = 0;
  let area = 0;
  for (const r of rows) {
    const c = r.copies || 1;
    panels += c;
    vol += ((r.length * r.width * r.thick) / 1e9) * c;
    area += ((r.length * r.width) / 1e6) * c;
  }
  return {
    panelCount: panels,
    volumeM3: Math.round(vol * 1000) / 1000,
    totalAreaSqm: Math.round(area * 100) / 100,
  };
}
