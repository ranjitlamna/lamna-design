import { useWorkspace, useWorkspaceStore, type Tool } from '../../../stores/workspace.store';
import {
  SuArc,
  SuComponent,
  SuFollowMe,
  SuLine,
  SuMove,
  SuPaint,
  SuOrbit,
  SuPan,
  SuPushPull,
  SuRotate,
  SuScale,
  SuSelect,
  SuTape,
  SuZoomExtents,
} from './sketchupIcons';
import { sanitizeToolForView } from '../../../lib/toolContext';

interface PaletteTool {
  id: Tool | 'materials' | 'orbit-nav' | 'zoom-extents';
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** SketchUp key hint shown in the tooltip (sketchup keymap). */
  hint?: string;
}

/** SketchUp "Large Tool Set" — two-column vertical palette. */
const PALETTE: { group: string; tools: PaletteTool[] }[] = [
  { group: 'Select and finish', tools: [
    { id: 'select', label: 'Select', Icon: SuSelect, hint: 'Space' },
    { id: 'materials', label: 'Materials', Icon: SuPaint, hint: 'B' },
  ] },
  { group: 'Draw', tools: [
    { id: 'wall', label: 'Line (wall)', Icon: SuLine, hint: 'L' },
    { id: 'arc-wall', label: 'Arc wall', Icon: SuArc },
  ] },
  { group: 'Model', tools: [
    { id: 'move', label: 'Move', Icon: SuMove, hint: 'M' },
    { id: 'massing', label: 'Push/Pull', Icon: SuPushPull, hint: 'P' },
    { id: 'rotate', label: 'Rotate', Icon: SuRotate, hint: 'Q' },
    { id: 'sweep', label: 'Follow Me', Icon: SuFollowMe },
    { id: 'scale', label: 'Scale', Icon: SuScale, hint: 'S' },
    { id: 'furnish', label: 'Components', Icon: SuComponent, hint: 'R' },
  ] },
  { group: 'Measure', tools: [
    { id: 'measure', label: 'Tape measure', Icon: SuTape, hint: 'T' },
  ] },
  { group: 'Navigate', tools: [
    { id: 'orbit-nav', label: 'Orbit', Icon: SuOrbit, hint: 'O' },
    { id: 'pan', label: 'Pan', Icon: SuPan, hint: 'H' },
    { id: 'zoom-extents', label: 'Zoom extents', Icon: SuZoomExtents },
  ] },
];
export function SketchUpToolPalette() {
  const active = useWorkspace((s) => s.activeTool);
  const orbitNav = useWorkspace((s) => s.orbitNavActive);
  const viewMode = useWorkspace((s) => s.viewMode);
  const setTool = useWorkspaceStore((s) => s.setTool);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setOrbitNavActive = useWorkspaceStore((s) => s.setOrbitNavActive);
  const requestZoomExtents = useWorkspaceStore((s) => s.requestZoomExtents);

  const pick = (t: PaletteTool) => {
    if (t.id === 'materials') { useWorkspaceStore.getState().openPanel('materials'); return; }
    if (t.id === 'zoom-extents') {
      requestZoomExtents();
      return;
    }
    if (t.id === 'orbit-nav') {
      if (viewMode !== '3d' && viewMode !== 'walkthrough') setViewMode('3d');
      setOrbitNavActive(true);
      return;
    }
    const tool = t.id as Tool;
    // Plan-only tools need a plan canvas — flip pure-3D view to split.
    if (sanitizeToolForView(tool, viewMode) !== tool) setViewMode('split');
    setOrbitNavActive(false);
    setTool(tool);
    if (tool === 'furnish') useWorkspaceStore.getState().openPanel('catalog', { toggle: false });
  };

  const isActive = (t: PaletteTool) =>
    t.id === 'orbit-nav' ? orbitNav : t.id !== 'zoom-extents' && active === t.id && !orbitNav;

  return (
    <div
      className="flex shrink-0 flex-col gap-1 overflow-y-auto border-r border-[color:var(--border)] bg-[color:var(--card)] px-1.5 py-2"
      data-tour="sketchup-palette"
    >
      {PALETTE.map(({ group, tools }) => (
        <div key={group} role="group" aria-label={group} className="grid grid-cols-2 gap-0.5 border-b border-[color:var(--border)] pb-1 last:border-0">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              title={`${t.label}${t.hint ? ` (${t.hint})` : ''}`}
              onClick={() => pick(t)}
              className={`flex size-9 items-center justify-center rounded-md border transition ${
                isActive(t)
                  ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/15 text-[color:var(--primary)]'
                  : 'border-transparent text-[color:var(--muted-foreground)] hover:border-[color:var(--border)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
              }`}
            >
              <t.Icon className="size-6" />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
