import type { PanelId, Tool, ViewMode } from '../stores/workspace.store';

export type KeymapProfile = 'lamna' | 'sketchup';

export interface ShortcutEntry {
  combo: string;
  description: string;
  scope: 'global' | 'tool' | 'view' | 'edit' | 'panel';
}

/** Lamna default single-key tool map (unchanged from pre-SketchUp profile). */
export const LAMNA_TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  w: 'wall',
  d: 'door',
  n: 'window',
  t: 'tile',
  m: 'measure',
  k: 'sketcher',
  f: 'furnish',
  c: 'column',
  q: 'beam',
  b: 'massing',
  e: 'sketch-3d',
  s: 'section',
  l: 'filler',
  g: 'angular',
  o: 'worktop',
  y: 'comment',
  i: 'draft-line',
  p: 'draft-polyline',
  u: 'draft-spline',
  h: 'hatch',
  j: 'offset',
  r: 'fillet',
  x: 'trim',
  a: 'draft-arc',
};

/** SketchUp-style tool bindings (Phase A — migration muscle memory). */
export const SKETCHUP_TOOL_KEYS: Record<string, Tool> = {
  ' ': 'select',
  m: 'move',
  q: 'rotate',
  s: 'scale',
  p: 'massing',
  l: 'wall',
  r: 'sketch-3d',
  t: 'measure',
  h: 'pan',

  f: 'offset',
  w: 'window',
  d: 'door',
  n: 'window',
  k: 'sketcher',
  c: 'sketch-3d',

  y: 'comment',
  i: 'draft-line',
  a: 'draft-arc',
  u: 'draft-spline',
  j: 'offset',
  x: 'trim',
};

export const VIEW_KEYS: Record<string, ViewMode> = {
  '0': 'split-pe',
  '1': 'plan',
  '2': '3d',
  '3': 'split',
  '4': 'elevation',
  '5': 'section',
  '6': 'quad',
  '7': 'walkthrough',
  '8': 'triple',
};

export function toolKeysForProfile(profile: KeymapProfile): Record<string, Tool> {
  return profile === 'sketchup' ? SKETCHUP_TOOL_KEYS : LAMNA_TOOL_KEYS;
}

export function shortcutsForProfile(profile: KeymapProfile): ShortcutEntry[] {
  if (profile === 'sketchup') {
    return [
      { combo: 'Space', description: 'Select tool', scope: 'tool' },
      { combo: 'M', description: 'Move tool', scope: 'tool' },
      { combo: 'Ctrl during Move', description: 'Toggle cabinet copy after picking a reference point', scope: 'tool' },
      { combo: 'Q', description: 'Rotate tool', scope: 'tool' },
      { combo: 'S', description: 'Scale tool', scope: 'tool' },
      { combo: 'P', description: 'Push/pull (massing)', scope: 'tool' },
      { combo: 'L', description: 'Line (wall)', scope: 'tool' },
      { combo: 'R / C', description: 'Rectangle / circle on a 3D face', scope: 'tool' },
      { combo: 'Shift+R', description: 'Place a component', scope: 'tool' },
      { combo: 'B', description: 'Materials', scope: 'tool' },
      { combo: 'T', description: 'Tape measure', scope: 'tool' },
      { combo: 'H', description: 'Pan tool', scope: 'tool' },
      { combo: 'A', description: 'Draft arc', scope: 'tool' },
      { combo: 'U', description: 'CAD Spline tool', scope: 'tool' },
      { combo: 'I', description: 'CAD Line tool', scope: 'tool' },
      { combo: 'F / J', description: 'Offset tool', scope: 'tool' },
      { combo: 'X', description: 'Trim tool', scope: 'tool' },
      { combo: 'O', description: 'Orbit (3D view)', scope: 'tool' },
      { combo: 'Shift+Z', description: 'Zoom extents', scope: 'tool' },
      { combo: 'Z', description: 'Zoom (drag up or down)', scope: 'tool' },
      { combo: 'Right / Left during Plan Move', description: 'Lock the X / Y axis', scope: 'tool' },
      { combo: 'Shift during Plan Move', description: 'Hold the current move direction', scope: 'tool' },
      { combo: '[x, y] / <dx, dy>', description: 'Move to a Plan point or by a Plan offset', scope: 'tool' },
      { combo: '1', description: 'Plan view', scope: 'view' },
      { combo: '2', description: '3D view', scope: 'view' },
      { combo: '3', description: 'Split view', scope: 'view' },
      { combo: 'Ctrl+Z', description: 'Undo', scope: 'edit' },
      { combo: 'Ctrl+C', description: 'Copy selected cabinets', scope: 'edit' },
      { combo: 'Ctrl+V', description: 'Paste cabinets into the active room', scope: 'edit' },
      { combo: 'Ctrl+Shift+Z / Ctrl+Y', description: 'Redo', scope: 'edit' },
      { combo: 'Delete / Backspace', description: 'Remove selection', scope: 'edit' },
      { combo: 'Esc', description: 'Cancel / select', scope: 'global' },
      { combo: 'Ctrl+K / ⌘K / Shift+S', description: 'Command palette', scope: 'global' },
      { combo: '?', description: 'Show shortcuts', scope: 'global' },
    ];
  }
  return LAMNA_SHORTCUTS;
}

/** Frozen Lamna shortcut list — regression baseline for profile parity tests. */
export const LAMNA_SHORTCUTS: ShortcutEntry[] = [
  { combo: 'V', description: 'Select tool', scope: 'tool' },
  { combo: 'W', description: 'Wall tool', scope: 'tool' },
  { combo: 'D', description: 'Door tool', scope: 'tool' },
  { combo: 'N', description: 'Window tool', scope: 'tool' },
  { combo: 'T', description: 'Tile tool', scope: 'tool' },
  { combo: 'M', description: 'Measure tool', scope: 'tool' },
  { combo: 'K', description: 'Sketcher tool', scope: 'tool' },
  { combo: 'F', description: 'Furnish tool', scope: 'tool' },
  { combo: 'Space', description: 'Pan (hold)', scope: 'tool' },
  { combo: 'Z', description: 'Zoom extents', scope: 'tool' },
  { combo: '1', description: 'Plan view', scope: 'view' },
  { combo: '2', description: '3D view', scope: 'view' },
  { combo: '3', description: 'Split view', scope: 'view' },
  { combo: '0', description: 'Plan + elevation view', scope: 'view' },
  { combo: '4', description: 'Elevation view', scope: 'view' },
  { combo: '5', description: 'Section view', scope: 'view' },
  { combo: '6', description: 'Quad view', scope: 'view' },
  { combo: '7', description: 'Walk-through view', scope: 'view' },
  { combo: '8', description: 'Triple view (plan + 3D + elevation)', scope: 'view' },
  { combo: 'C', description: 'Column tool', scope: 'tool' },
  { combo: 'Q', description: 'Beam tool', scope: 'tool' },
  { combo: 'B', description: 'Massing (3D push/pull)', scope: 'tool' },
  { combo: 'E', description: '3D sketch on face → massing', scope: 'tool' },
  { combo: 'Ctrl+K / ⌘K', description: 'Command palette', scope: 'global' },
  { combo: 'Shift+L', description: 'Toggle Floors panel', scope: 'panel' },
  { combo: 'Shift+I', description: 'Toggle Inspector panel', scope: 'panel' },
  { combo: 'Shift+C', description: 'Toggle Catalog panel', scope: 'panel' },
  { combo: 'O', description: 'Worktop tool', scope: 'tool' },
  { combo: 'Y', description: 'Comment tool', scope: 'tool' },
  { combo: 'I', description: 'CAD Line tool', scope: 'tool' },
  { combo: 'P', description: 'CAD Polyline tool', scope: 'tool' },
  { combo: 'U', description: 'CAD Spline tool', scope: 'tool' },
  {
    combo: 'H',
    description:
      'Hatch tool (other tools); in Select: H hide selection, Shift+H isolate, Alt+H unhide all',
    scope: 'tool',
  },
  { combo: 'J', description: 'Offset tool', scope: 'tool' },
  { combo: 'R', description: 'Fillet tool', scope: 'tool' },
  { combo: 'X', description: 'Trim tool', scope: 'tool' },
  { combo: 'A', description: 'CAD Arc tool', scope: 'tool' },
  { combo: 'Ctrl+Z', description: 'Undo', scope: 'edit' },
  { combo: 'Ctrl+C', description: 'Copy selected cabinets', scope: 'edit' },
  { combo: 'Ctrl+V', description: 'Paste cabinets into the active room', scope: 'edit' },
  { combo: 'Ctrl+Shift+Z / Ctrl+Y', description: 'Redo', scope: 'edit' },
  {
    combo: 'Delete / Backspace',
    description:
      'Remove selected item (module, wall, door, window, column, beam, dimension, wardrobe insert)',
    scope: 'edit',
  },
  { combo: 'Esc', description: 'Cancel current action', scope: 'global' },
  { combo: '?', description: 'Show shortcuts', scope: 'global' },
];

/** @deprecated use shortcutsForProfile('lamna') — kept for existing imports. */
export const SHORTCUTS = LAMNA_SHORTCUTS;

export function panelToggleForKey(
  profile: KeymapProfile,
  key: string,
  shift: boolean
): PanelId | null {
  if (profile !== 'lamna' || !shift) return null;
  if (key === 'l') return 'floors';
  if (key === 'i') return 'inspector';
  if (key === 'c') return 'catalog';
  return null;
}
