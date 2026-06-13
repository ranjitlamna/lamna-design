import {
  ArrowPathIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ArrowsRightLeftIcon,
  CubeIcon,
  CursorArrowRaysIcon,
  GlobeAltIcon,
  HandRaisedIcon,
  PencilIcon,
  Square3Stack3DIcon,
  Squares2X2Icon,
  ViewfinderCircleIcon,
} from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore, type Tool } from '../../../stores/workspace.store';
import { sanitizeToolForView } from '../../../lib/toolContext';

interface PaletteTool {
  id: Tool | 'orbit-nav' | 'zoom-extents';
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** SketchUp key hint shown in the tooltip (sketchup keymap). */
  hint?: string;
}

/** SketchUp "Large Tool Set" — two-column vertical palette. */
const PALETTE: PaletteTool[][] = [
  [
    { id: 'select', label: 'Select', Icon: CursorArrowRaysIcon, hint: 'Space' },
    { id: 'wall', label: 'Line (wall)', Icon: PencilIcon, hint: 'L' },
  ],
  [
    { id: 'move', label: 'Move', Icon: ArrowsPointingOutIcon, hint: 'M' },
    { id: 'rotate', label: 'Rotate', Icon: ArrowPathIcon, hint: 'Q' },
  ],
  [
    { id: 'scale', label: 'Scale', Icon: ArrowsPointingInIcon, hint: 'S' },
    { id: 'massing', label: 'Push/Pull', Icon: CubeIcon, hint: 'P' },
  ],
  [
    { id: 'measure', label: 'Tape measure', Icon: ArrowsRightLeftIcon, hint: 'T' },
    { id: 'furnish', label: 'Components', Icon: Squares2X2Icon, hint: 'R' },
  ],
  [
    { id: 'pan', label: 'Pan', Icon: HandRaisedIcon, hint: 'H' },
    { id: 'orbit-nav', label: 'Orbit', Icon: GlobeAltIcon, hint: 'O' },
  ],
  [
    { id: 'zoom-extents', label: 'Zoom extents', Icon: ViewfinderCircleIcon, hint: 'Z' },
    { id: 'sweep', label: 'Follow Me', Icon: Square3Stack3DIcon, hint: 'F' },
  ],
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
  };

  const isActive = (t: PaletteTool) =>
    t.id === 'orbit-nav' ? orbitNav : t.id !== 'zoom-extents' && active === t.id && !orbitNav;

  return (
    <div
      className="flex flex-col gap-1 border-r border-[color:var(--border)] bg-[color:var(--card)] px-1.5 py-2"
      data-tour="sketchup-palette"
    >
      {PALETTE.map((row, i) => (
        <div key={i} className="grid grid-cols-2 gap-1">
          {row.map((t) => (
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
              <t.Icon className="size-5" />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
