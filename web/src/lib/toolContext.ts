import type { Tool, ViewMode } from '../stores/workspace.store';

const TOOLS_3D_ONLY: ReadonlySet<Tool> = new Set(['massing', 'sketch-3d']);

const TOOLS_PLAN_ONLY: ReadonlySet<Tool> = new Set([
  'wall',
  'arc-wall',
  'door',
  'window',
  'tile',
  'measure',
  'sketcher',
  'furnish',
  'column',
  'beam',
  'sweep',
  'section',
  'angular',
  'dimension',
  'filler',
  'worktop',
  'comment',
  'draft-line',
  'draft-polyline',
  'draft-spline',
  'hatch',
  'offset',
  'fillet',
  'trim',
  'extend',
  'draft-arc',
  'leader',
  'area-tag',
]);

// `move` / `rotate` / `scale` work in BOTH plan (Konva tools) and 3D
// (TransformControls gizmos in Preview3D) so they survive every view.

const VIEW_MODES_WITH_3D: ReadonlySet<ViewMode> = new Set([
  '3d',
  'split',
  'split-pe',
  'triple',
  'quad',
  'walkthrough',
]);

const VIEW_MODES_WITH_PLAN: ReadonlySet<ViewMode> = new Set([
  'plan',
  'split',
  'split-pe',
  'triple',
  'quad',
  'elevation',
]);

export function viewHas3d(viewMode: ViewMode): boolean {
  return VIEW_MODES_WITH_3D.has(viewMode);
}

export function viewHasPlan(viewMode: ViewMode): boolean {
  return VIEW_MODES_WITH_PLAN.has(viewMode);
}

/** Fall back to `select` when the active tool cannot run in the current view. */
export function sanitizeToolForView(tool: Tool, viewMode: ViewMode): Tool {
  if (tool === 'pan' || tool === 'zoom' || tool === 'orbit') return tool;
  if (TOOLS_3D_ONLY.has(tool) && !viewHas3d(viewMode)) return 'select';
  if (TOOLS_PLAN_ONLY.has(tool) && !viewHasPlan(viewMode)) return 'select';
  return tool;
}
