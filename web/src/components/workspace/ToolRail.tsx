import {
  SuArc,
  SuArc2,
  SuArea,
  SuComponent,
  SuDoor,
  SuExtend,
  SuFillet,
  SuFollowMe,
  SuFreehand,
  SuHatch,
  SuLeader,
  SuLine,
  SuMove,
  SuOffset,
  SuPan,
  SuPolyline,
  SuProtractor,
  SuPushPull,
  SuRotate,
  SuScale,
  SuSection,
  SuSelect,
  SuSketchFace,
  SuSpline,
  SuTape,
  SuTrim,
  SuWindow,
  SuPaint,
  SuZoomExtents,
} from './sketchup/sketchupIcons';
import {
  Bars3Icon,
  BuildingOffice2Icon,
  ChatBubbleLeftIcon,
  Bars3BottomLeftIcon,
  CubeIcon,
  RectangleGroupIcon,
  Square3Stack3DIcon,
  ViewfinderCircleIcon,
} from '@heroicons/react/24/outline';
import { useEffect, useRef, useState } from 'react';
import {
  useWorkspace,
  useWorkspaceStore,
  resolveWidePanelPresentation,
  WIDE_PANEL_IDS,
  type PanelId,
  type Tool,
  type WorkspaceStage,
} from '../../stores/workspace.store';
import { isSalesMode, SALES_TOOL_IDS } from '../../lib/salesMode';

interface ToolDef {
  id: Tool;
  label: string;
  shortcut: string;
  Icon: React.ComponentType<{ className?: string }>;
  hint?: string;
}

const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'V', Icon: SuSelect, hint: 'Pick rooms, walls, modules' },
  { id: 'move', label: 'Move', shortcut: 'M', Icon: SuMove, hint: 'Click entity, click destination (SketchUp-style)' },
  { id: 'rotate', label: 'Rotate', shortcut: 'Q', Icon: SuRotate, hint: 'Center → reference → sweep angle' },
  { id: 'scale', label: 'Scale', shortcut: 'S', Icon: SuScale, hint: 'Scale decor items (catalog modules stay parametric)' },
  { id: 'wall', label: 'Wall', shortcut: 'W', Icon: SuLine, hint: 'Draw walls (click to add segments)' },
  { id: 'arc-wall', label: 'Arc wall', shortcut: '', Icon: SuArc, hint: 'Three-point curved wall; VCB types radius after chord' },
  { id: 'door', label: 'Door', shortcut: 'D', Icon: SuDoor, hint: 'Place doors on a wall' },
  { id: 'window', label: 'Window', shortcut: 'N', Icon: SuWindow, hint: 'Place windows on a wall' },
  { id: 'tile', label: 'Tile', shortcut: 'T', Icon: SuPaint, hint: 'Paint floor tiling pattern' },
  { id: 'measure', label: 'Measure', shortcut: 'M', Icon: SuTape, hint: 'Two-click distance' },
  { id: 'sketcher', label: 'Sketcher', shortcut: 'K', Icon: SuFreehand, hint: 'Free-form polylines' },
  { id: 'furnish', label: 'Furnish', shortcut: 'F', Icon: SuComponent, hint: 'Browse modules to drop in' },
  { id: 'massing', label: 'Massing', shortcut: 'B', Icon: SuPushPull, hint: 'Push/pull faces of the selected module in 3D' },
  {
    id: 'sketch-3d',
    label: '3D sketch',
    shortcut: 'E',
    Icon: SuSketchFace,
    hint: 'Pick a face in 3D, draw rect/circle/arc, extrude to massing',
  },
  { id: 'sweep', label: 'Follow Me', shortcut: 'F', Icon: SuFollowMe, hint: 'Sweep profile along path or lathe (SketchUp shell also has palette)' },
  { id: 'draft-spline', label: 'Spline', shortcut: 'U', Icon: SuSpline, hint: 'Curved plan paths for fronts and mouldings' },
  { id: 'section', label: 'Section', shortcut: 'S', Icon: SuSection, hint: 'Two-click section plane' },
  { id: 'angular', label: 'Angle', shortcut: 'G', Icon: SuProtractor, hint: 'Three-click angular dimension' },
  { id: 'filler', label: 'Filler', shortcut: 'L', Icon: Bars3BottomLeftIcon, hint: 'Drop a scribe filler / panel strip' },
  { id: 'worktop', label: 'Worktop', shortcut: 'O', Icon: Square3Stack3DIcon, hint: 'Click to build a worktop over nearby base cabinets' },
  { id: 'comment', label: 'Comment', shortcut: 'Y', Icon: ChatBubbleLeftIcon, hint: 'Pin a comment to a point on the plan' },
  { id: 'draft-line', label: 'Line', shortcut: 'I', Icon: SuLine, hint: 'Two-click CAD line (chains)' },
  { id: 'draft-polyline', label: 'Polyline', shortcut: 'P', Icon: SuPolyline, hint: 'Multi-click polyline (double-click to commit)' },
  { id: 'hatch', label: 'Hatch', shortcut: 'H', Icon: SuHatch, hint: 'Closed polygon with hatch fill' },
  { id: 'offset', label: 'Offset', shortcut: 'J', Icon: SuOffset, hint: 'Pick segment, click to set offset side+distance' },
  { id: 'fillet', label: 'Fillet', shortcut: 'R', Icon: SuFillet, hint: 'Round a corner between two segments' },
  { id: 'trim', label: 'Trim', shortcut: 'X', Icon: SuTrim, hint: 'Trim a segment at a cutter line' },
  { id: 'extend', label: 'Extend', shortcut: '', Icon: SuExtend, hint: 'Grow a segment to a boundary' },
  { id: 'draft-arc', label: 'Arc', shortcut: 'A', Icon: SuArc2, hint: 'Center, start, end — CAD arc' },
  { id: 'leader', label: 'Leader', shortcut: '', Icon: SuLeader, hint: 'Leader note with arrow' },
  { id: 'area-tag', label: 'Area tag', shortcut: '', Icon: SuArea, hint: 'Pin an area label' },
];

const NAV_TOOLS: ToolDef[] = [
  { id: 'pan', label: 'Pan', shortcut: 'Space', Icon: SuPan, hint: 'Hold Space to pan' },
  { id: 'zoom', label: 'Zoom', shortcut: 'Z', Icon: SuZoomExtents, hint: 'Zoom to fit' },
];

type ToolCategoryId = 'layout' | 'fitout' | 'draft' | 'model3d';

const STAGE_TOOL_CATEGORY: Record<WorkspaceStage, ToolCategoryId> = {
  site: 'layout',
  design: 'layout',
  customize: 'fitout',
  visualize: 'model3d',
  present: 'layout',
  produce: 'layout',
};

interface ToolCategory {
  id: ToolCategoryId;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
  tools: ToolDef[];
}

const TOOL_CATEGORIES: ToolCategory[] = [
  {
    id: 'layout',
    label: 'Layout',
    shortLabel: 'Plan',
    Icon: RectangleGroupIcon,
    tools: TOOLS.filter((t) => ['select', 'move', 'rotate', 'scale', 'wall', 'arc-wall', 'measure', 'sketcher'].includes(t.id)),
  },
  {
    id: 'fitout',
    label: 'Fit-out',
    shortLabel: 'Fit',
    Icon: CubeIcon,
    tools: TOOLS.filter((t) => ['door', 'window', 'tile', 'furnish', 'filler', 'worktop'].includes(t.id)),
  },
  {
    id: 'draft',
    label: 'Drafting',
    shortLabel: 'CAD',
    Icon: Bars3Icon,
    tools: TOOLS.filter((t) =>
      ['angular', 'comment', 'draft-line', 'draft-polyline', 'hatch', 'offset', 'fillet', 'trim', 'extend', 'draft-arc', 'leader', 'area-tag'].includes(t.id)
    ),
  },
  {
    id: 'model3d',
    label: '3D',
    shortLabel: '3D',
    Icon: ViewfinderCircleIcon,
    tools: TOOLS.filter((t) => ['massing', 'sketch-3d', 'sweep', 'draft-spline', 'section'].includes(t.id)),
  },
];

function categoryForTool(tool: Tool): ToolCategoryId | null {
  return TOOL_CATEGORIES.find((category) => category.tools.some((t) => t.id === tool))?.id ?? null;
}

interface PanelDef {
  id: PanelId;
  label: string;
  shortcut?: string;
  Icon: React.ComponentType<{ className?: string }>;
  hint?: string;
}

// Left-rail panel toggles. Kept separate from TOOLS / NAV_TOOLS because
// these flip a panel's visibility rather than the active drawing tool.
// The Floors panel is the first inhabitant — it lives in the left dock zone
// and was previously always-on with no way to dismiss.
const LEFT_PANELS: PanelDef[] = [
  {
    id: 'floors',
    label: 'Floors',
    shortcut: 'Shift+L',
    Icon: BuildingOffice2Icon,
    hint: 'Stacked floor levels',
  },
  {
    id: 'buildings',
    label: 'Buildings',
    shortcut: 'Shift+B',
    Icon: BuildingOffice2Icon,
    hint: 'Campus buildings — clone and move',
  },
];

export function ToolRail() {
  const active = useWorkspace((s) => s.activeTool);
  const activeStage = useWorkspace((s) => s.activeStage);
  const setTool = useWorkspaceStore((s) => s.setTool);
  const requestZoomExtents = useWorkspaceStore((s) => s.requestZoomExtents);
  const slots = useWorkspace((s) => s.layout.slots);
  const togglePanelVisible = useWorkspaceStore((s) => s.togglePanelVisible);
  const setPanelZone = useWorkspaceStore((s) => s.setPanelZone);
  const toggleWidePanel = useWorkspaceStore((s) => s.toggleWidePanel);
  const [category, setCategory] = useState<ToolCategoryId>('layout');
  const salesOn = isSalesMode(
    useWorkspace((s) => s.salesMode),
    import.meta.env.VITE_SALES_MODE as string | undefined
  );
  const categories = salesOn
    ? TOOL_CATEGORIES.filter((c) => c.id === 'layout' || c.id === 'fitout')
    : TOOL_CATEGORIES;
  const activeCategory = categories.find((c) => c.id === category) ?? categories[0];
  const categoryTools = (activeCategory?.tools ?? []).filter((t) => !salesOn || SALES_TOOL_IDS.has(t.id));

  const prevStageRef = useRef(activeStage);
  useEffect(() => {
    if (prevStageRef.current !== activeStage) {
      prevStageRef.current = activeStage;
      setCategory(STAGE_TOOL_CATEGORY[activeStage]);
    }
  }, [activeStage]);

  useEffect(() => {
    const nextCategory = categoryForTool(active);
    if (nextCategory) setCategory(nextCategory);
  }, [active]);

  useEffect(() => {
    if (salesOn && category !== 'layout' && category !== 'fitout') {
      setCategory('layout');
    }
  }, [salesOn, category]);

  const togglePanel = (id: PanelId) => {
    // Wide-by-policy panels (Floors, Catalog, …) open as a centered sheet
    // so the floor cards / chip rows have the horizontal room they need.
    if (WIDE_PANEL_IDS.has(id)) {
      toggleWidePanel(id);
      return;
    }
    if (slots[id]?.zone !== 'left') setPanelZone(id, 'left');
    togglePanelVisible(id);
  };

  const isPanelActive = (id: PanelId): boolean => {
    if (!WIDE_PANEL_IDS.has(id)) {
      return !!slots[id]?.visible && slots[id]?.zone === 'left';
    }
    const s = useWorkspaceStore.getState();
    if (s.widePanel === id) return true;
    const sl = slots[id];
    return (
      resolveWidePanelPresentation(s.widePanelPresentation, id, s.activeStage) === 'tray' &&
      !!sl?.visible &&
      sl.zone === 'right'
    );
  };

  return (
    <aside
      className="flex flex-col items-center gap-1 border-r border-[color:var(--border)] bg-[color:var(--ws-rail)] px-1.5 py-2"
      style={{ width: 64 }}
      aria-label="Design tools"
      data-tour="tool-rail"
    >
      <div className="grid w-full grid-cols-2 gap-1" aria-label="Tool categories">
        {categories.map((c) => (
          <CategoryButton key={c.id} category={c} active={category === c.id} onSelect={() => setCategory(c.id)} />
        ))}
      </div>
      <div className="my-1 h-px w-9 bg-[color:var(--border)]" />
      <div className="w-full px-0.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
        {activeCategory?.label ?? 'Layout'}
      </div>
      <div className="ws-scrollbar-none flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden pr-0.5">
        {categoryTools.map((t) => (
          <ToolButton key={t.id} tool={t} active={active === t.id} onSelect={() => setTool(t.id)} />
        ))}
      </div>
      <div className="my-1 h-px w-9 bg-[color:var(--border)]" />
      <div className="flex flex-col items-center gap-1">
        {NAV_TOOLS.map((t) => (
          <ToolButton
            key={t.id}
            tool={t}
            active={active === t.id}
            onSelect={() => (t.id === 'zoom' ? requestZoomExtents() : setTool(t.id))}
          />
        ))}
      </div>
      <div className="my-1 h-px w-9 bg-[color:var(--border)]" />
      {LEFT_PANELS.map((p) => (
        <PanelToggleButton
          key={p.id}
          panel={p}
          active={isPanelActive(p.id)}
          onSelect={() => togglePanel(p.id)}
        />
      ))}
    </aside>
  );
}

function CategoryButton({
  category,
  active,
  onSelect,
}: {
  category: ToolCategory;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex h-9 min-w-0 flex-col items-center justify-center rounded-lg text-[9px] font-semibold transition ${
        active
          ? 'bg-[color:var(--ws-rail-active-bg)] text-[color:var(--ws-rail-active-fg)]'
          : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
      }`}
      onClick={onSelect}
      title={`${category.label} tools`}
      aria-label={`Show ${category.label} tools`}
      aria-pressed={active}
    >
      <category.Icon className="size-3.5" />
      <span className="leading-none">{category.shortLabel}</span>
    </button>
  );
}

function PanelToggleButton({
  panel,
  active,
  onSelect,
}: {
  panel: PanelDef;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="ws-tool-btn group"
      data-active={active}
      onClick={onSelect}
      title={`${panel.label}${panel.shortcut ? ` (${panel.shortcut})` : ''}${panel.hint ? ' — ' + panel.hint : ''}`}
      aria-label={`Toggle ${panel.label} panel`}
      aria-pressed={active}
    >
      <panel.Icon className="size-5" />
      <span
        className="
          pointer-events-none absolute left-full ml-3 z-30
          rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap
          bg-[color:var(--card)] text-[color:var(--foreground)]
          border border-[color:var(--border)] shadow-md
          opacity-0 -translate-x-1 transition-all duration-100
          group-hover:opacity-100 group-hover:translate-x-0
        "
      >
        {panel.label}
        {panel.shortcut && (
          <kbd className="ml-2 rounded bg-[color:var(--muted)] px-1 py-0.5 text-[10px]">
            {panel.shortcut}
          </kbd>
        )}
      </span>
    </button>
  );
}

function ToolButton({
  tool,
  active,
  onSelect,
}: {
  tool: ToolDef;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="ws-tool-btn group"
      data-active={active}
      onClick={onSelect}
      title={`${tool.label} (${tool.shortcut})${tool.hint ? ' — ' + tool.hint : ''}`}
      aria-label={`${tool.label} tool, shortcut ${tool.shortcut}`}
    >
      <tool.Icon className="size-5" />
      <span
        className="
          pointer-events-none absolute left-full ml-3 z-30
          rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap
          bg-[color:var(--card)] text-[color:var(--foreground)]
          border border-[color:var(--border)] shadow-md
          opacity-0 -translate-x-1 transition-all duration-100
          group-hover:opacity-100 group-hover:translate-x-0
        "
      >
        {tool.label}
        <kbd className="ml-2 rounded bg-[color:var(--muted)] px-1 py-0.5 text-[10px]">
          {tool.shortcut}
        </kbd>
      </span>
    </button>
  );
}
