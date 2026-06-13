import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowPathIcon,
  ArrowRightStartOnRectangleIcon,
  ArrowTrendingUpIcon,
  ArrowUturnRightIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ArrowsRightLeftIcon,
  Bars4Icon,
  ChevronDownIcon,
  CubeIcon,
  ChatBubbleLeftEllipsisIcon,
  CursorArrowRaysIcon,
  GlobeAltIcon,
  HandRaisedIcon,
  ListBulletIcon,
  PaintBrushIcon,
  PencilIcon,
  PhotoIcon,
  PresentationChartLineIcon,
  RectangleStackIcon,
  ScissorsIcon,
  ShareIcon,
  Square2StackIcon,
  Squares2X2Icon,
  SquaresPlusIcon,
  SparklesIcon,
  SwatchIcon,
  TagIcon,
  ViewfinderCircleIcon,
  WrenchScrewdriverIcon,
  WindowIcon,
} from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore, type Tool } from '../../../stores/workspace.store';
import { ViewModeSwitcher } from '../ViewModeSwitcher';
import { sanitizeToolForView } from '../../../lib/toolContext';
import { runCsgBooleanFromSelection, runCsgBatchSubtractFromSelection } from '../../../lib/csgSelection';
import { PatternArrayDialog } from '../PatternArrayDialog';
import { JaaliWizard } from '../JaaliWizard';
import { useOptionalDesignId } from '../dock/DesignContext';

/** "Getting Started"-style top toolbar tools (the left palette repeats them). */
const SKETCHUP_TOOLS: { id: Tool; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'select', label: 'Select', hint: 'Space', Icon: CursorArrowRaysIcon },
  { id: 'wall', label: 'Line (wall)', hint: 'L', Icon: PencilIcon },
  { id: 'move', label: 'Move', hint: 'M', Icon: ArrowsPointingOutIcon },
  { id: 'rotate', label: 'Rotate', hint: 'Q', Icon: ArrowPathIcon },
  { id: 'scale', label: 'Scale', hint: 'S', Icon: ArrowsPointingInIcon },
  { id: 'massing', label: 'Push/Pull', hint: 'P', Icon: CubeIcon },
  { id: 'measure', label: 'Tape measure', hint: 'T', Icon: ArrowsRightLeftIcon },
  { id: 'tile', label: 'Paint', hint: 'B', Icon: PaintBrushIcon },
  { id: 'furnish', label: 'Components', hint: 'R', Icon: Squares2X2Icon },
];

/** Openings + CAD drafting tools — previously palette/shortcut-only. */
const DRAFT_TOOLS: { id: Tool; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'door', label: 'Door', hint: 'D', Icon: ArrowRightStartOnRectangleIcon },
  { id: 'window', label: 'Window', hint: 'N', Icon: WindowIcon },
  { id: 'draft-polyline', label: 'Polyline', hint: 'P / A', Icon: ShareIcon },
  { id: 'draft-spline', label: 'Spline (curves)', hint: 'U', Icon: ArrowTrendingUpIcon },
  { id: 'offset', label: 'Offset', hint: 'J', Icon: Square2StackIcon },
  { id: 'fillet', label: 'Fillet', hint: 'R', Icon: ArrowUturnRightIcon },
  { id: 'trim', label: 'Trim', hint: 'X', Icon: ScissorsIcon },
  { id: 'hatch', label: 'Hatch', hint: 'H', Icon: Bars4Icon },
];

type ToolbarMenu = 'edit' | 'build' | 'outputs' | 'collaboration' | null;

export function SketchUpToolbar() {
  const navigate = useNavigate();
  const designId = useOptionalDesignId();
  const active = useWorkspace((s) => s.activeTool);
  const orbitNav = useWorkspace((s) => s.orbitNavActive);
  const setTool = useWorkspaceStore((s) => s.setTool);
  const viewMode = useWorkspace((s) => s.viewMode);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setOrbitNavActive = useWorkspaceStore((s) => s.setOrbitNavActive);
  const requestZoomExtents = useWorkspaceStore((s) => s.requestZoomExtents);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const openProducePanel = useWorkspaceStore((s) => s.openProducePanel);
  const keymap = useWorkspace((s) => s.keymap);
  const setKeymap = useWorkspaceStore((s) => s.setKeymap);
  const [openMenu, setOpenMenu] = useState<ToolbarMenu>(null);
  const [arrayDialogOpen, setArrayDialogOpen] = useState(false);
  const [jaaliOpen, setJaaliOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDoc = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [openMenu]);

  useEffect(() => {
    const onOpenPatternArray = () => setArrayDialogOpen(true);
    const onOpenJaali = () => setJaaliOpen(true);
    window.addEventListener('lamna-open-pattern-array', onOpenPatternArray);
    window.addEventListener('lamna-open-jaali-wizard', onOpenJaali);
    return () => {
      window.removeEventListener('lamna-open-pattern-array', onOpenPatternArray);
      window.removeEventListener('lamna-open-jaali-wizard', onOpenJaali);
    };
  }, []);

  const closeMenu = () => setOpenMenu(null);

  const openConstructionMethods = () => {
    closeMenu();
    openProducePanel('construction-methods');
  };

  const openDockPanel = (panelId: Parameters<typeof openPanel>[0], opts?: { toggle?: boolean }) => {
    closeMenu();
    openPanel(panelId, opts);
  };

  const goManufacturing = () => {
    closeMenu();
    if (designId) navigate(`/manufacturing/${designId}`);
  };

  const openPublishToFactory = () => {
    closeMenu();
    openDockPanel('outputs-hub', { toggle: false });
  };

  const pickTool = (tool: Tool) => {
    // Plan-only tools (wall, measure, furnish…) need a plan canvas — flip
    // pure-3D view to split so the tool is immediately usable.
    if (sanitizeToolForView(tool, viewMode) !== tool) setViewMode('split');
    setOrbitNavActive(false);
    setTool(tool);
  };

  const btnCls = (isActive: boolean) =>
    `flex size-8 items-center justify-center rounded-md transition ${
      isActive
        ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)] ring-1 ring-[color:var(--primary)]/40'
        : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
    }`;

  return (
    <div className="flex items-center gap-1 border-b border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1">
      {SKETCHUP_TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          title={`${t.label} (${t.hint})`}
          onClick={() => pickTool(t.id)}
          className={btnCls(active === t.id && !orbitNav)}
        >
          <t.Icon className="size-[18px]" />
        </button>
      ))}
      <div className="mx-1 h-5 w-px bg-[color:var(--border)]" />
      {DRAFT_TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          title={`${t.label} (${t.hint})`}
          onClick={() => pickTool(t.id)}
          className={btnCls(active === t.id && !orbitNav)}
        >
          <t.Icon className="size-[18px]" />
        </button>
      ))}
      <div className="mx-1 h-5 w-px bg-[color:var(--border)]" />
      <button
        type="button"
        title="Orbit (O)"
        onClick={() => {
          if (viewMode !== '3d' && viewMode !== 'walkthrough') setViewMode('3d');
          setOrbitNavActive(true);
        }}
        className={btnCls(orbitNav)}
      >
        <GlobeAltIcon className="size-[18px]" />
      </button>
      <button type="button" title="Pan (H)" onClick={() => pickTool('pan')} className={btnCls(active === 'pan' && !orbitNav)}>
        <HandRaisedIcon className="size-[18px]" />
      </button>
      <button
        type="button"
        title="Zoom extents (Z / Shift+Z drag-zoom)"
        onClick={() => requestZoomExtents()}
        className={btnCls(false)}
      >
        <ViewfinderCircleIcon className="size-[18px]" />
      </button>
      <div className="mx-1 h-5 w-px bg-[color:var(--border)]" />
      <button
        type="button"
        title="Pattern array (grid / radial)"
        data-testid="sketchup-pattern-array"
        onClick={() => setArrayDialogOpen(true)}
        className={btnCls(false)}
      >
        <SquaresPlusIcon className="size-[18px]" />
      </button>
      <button
        type="button"
        title="Jaali wizard (fretwork macro)"
        data-testid="sketchup-jaali"
        onClick={() => setJaaliOpen(true)}
        className={btnCls(false)}
      >
        <SparklesIcon className="size-[18px]" />
      </button>
      <div ref={menuRef} className="relative flex items-center gap-0.5">
        <ToolbarMenuButton
          label="Edit"
          testId="sketchup-toolbar-edit"
          active={openMenu === 'edit'}
          onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
        />
        {openMenu === 'edit' ? (
          <ToolbarMenu>
            <ToolbarMenuAction
              label="Boolean subtract"
              hint="2 solids"
              onClick={() => {
                closeMenu();
                runCsgBooleanFromSelection('subtract');
              }}
            />
            <ToolbarMenuAction
              label="Boolean union"
              onClick={() => {
                closeMenu();
                runCsgBooleanFromSelection('union');
              }}
            />
            <ToolbarMenuAction
              label="Boolean intersect"
              onClick={() => {
                closeMenu();
                runCsgBooleanFromSelection('intersect');
              }}
            />
            <ToolbarMenuAction
              label="Batch subtract"
              hint="panel + cutters"
              onClick={() => {
                closeMenu();
                runCsgBatchSubtractFromSelection();
              }}
            />
          </ToolbarMenu>
        ) : null}
        <ToolbarMenuButton
          label="Build"
          testId="sketchup-toolbar-build"
          active={openMenu === 'build'}
          onClick={() => setOpenMenu(openMenu === 'build' ? null : 'build')}
        />
        {openMenu === 'build' ? (
          <ToolbarMenu>
            <ToolbarMenuAction
              icon={<WrenchScrewdriverIcon className="size-3.5" />}
              label="Construction methods"
              hint="produce rail"
              onClick={openConstructionMethods}
            />
          </ToolbarMenu>
        ) : null}
        <ToolbarMenuButton
          label="Outputs"
          testId="sketchup-toolbar-outputs"
          active={openMenu === 'outputs'}
          onClick={() => setOpenMenu(openMenu === 'outputs' ? null : 'outputs')}
        />
        {openMenu === 'outputs' ? (
          <ToolbarMenu align="right">
            <ToolbarMenuAction
              icon={<RectangleStackIcon className="size-3.5" />}
              label="Outputs hub"
              onClick={() => openDockPanel('outputs-hub')}
            />
            <ToolbarMenuAction
              icon={<PresentationChartLineIcon className="size-3.5" />}
              label="Sheets"
              onClick={() => openDockPanel('sheets')}
            />
            <ToolbarMenuAction
              icon={<ShareIcon className="size-3.5" />}
              label="IFC / Interop"
              onClick={() => openDockPanel('interop')}
            />
            <ToolbarMenuAction
              icon={<PhotoIcon className="size-3.5" />}
              label="DXF tracing"
              onClick={() => openDockPanel('tracing')}
            />
            <ToolbarMenuAction
              icon={<WrenchScrewdriverIcon className="size-3.5" />}
              label="Manufacturing"
              hint="cutlist · nest"
              testId="sketchup-manufacturing"
              onClick={goManufacturing}
            />
            <ToolbarMenuAction
              icon={<TagIcon className="size-3.5" />}
              label="Publish to factory"
              hint="handoff + labels"
              testId="sketchup-publish-factory"
              onClick={openPublishToFactory}
            />
          </ToolbarMenu>
        ) : null}
        <ToolbarMenuButton
          label="Collaboration"
          testId="sketchup-toolbar-collaboration"
          active={openMenu === 'collaboration'}
          onClick={() => setOpenMenu(openMenu === 'collaboration' ? null : 'collaboration')}
        />
        {openMenu === 'collaboration' ? (
          <ToolbarMenu align="right">
            <ToolbarMenuAction
              icon={<ShareIcon className="size-3.5" />}
              label="Share link"
              hint="read-only viewer"
              onClick={() => openDockPanel('share')}
            />
            <ToolbarMenuAction
              icon={<ChatBubbleLeftEllipsisIcon className="size-3.5" />}
              label="Comments"
              hint="3D threads"
              onClick={() => {
                openDockPanel('comments');
                pickTool('comment');
              }}
            />
          </ToolbarMenu>
        ) : null}
      </div>
      <div className="ml-auto flex items-center gap-2">
        <ViewModeSwitcher />
        <select
          value={keymap}
          onChange={(e) => setKeymap(e.target.value as 'lamna' | 'sketchup')}
          className="rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1.5 py-1 text-[10px]"
          aria-label="Keymap profile"
        >
          <option value="sketchup">SketchUp keys</option>
          <option value="lamna">Lamna keys</option>
        </select>
      </div>
      <PatternArrayDialog open={arrayDialogOpen} onClose={() => setArrayDialogOpen(false)} />
      <JaaliWizard open={jaaliOpen} onClose={() => setJaaliOpen(false)} />
    </div>
  );
}

function ToolbarMenuButton({
  label,
  active,
  onClick,
  testId,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium transition ${
        active
          ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)] ring-1 ring-[color:var(--primary)]/40'
          : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
      }`}
    >
      {label}
      <ChevronDownIcon className="size-3" />
    </button>
  );
}

function ToolbarMenu({
  children,
  align = 'left',
}: {
  children: ReactNode;
  align?: 'left' | 'right';
}) {
  return (
    <div
      className={`absolute top-full z-50 mt-1 min-w-[200px] rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-1 text-xs shadow-[var(--ws-shadow-strong)] ${
        align === 'right' ? 'right-0' : 'left-0'
      }`}
    >
      {children}
    </div>
  );
}

function ToolbarMenuAction({
  icon,
  label,
  hint,
  testId,
  onClick,
}: {
  icon?: ReactNode;
  label: string;
  hint?: string;
  testId?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-[color:var(--muted)]"
    >
      <span className="inline-flex items-center gap-1.5">
        {icon}
        {label}
      </span>
      {hint ? <span className="text-[10px] text-[color:var(--muted-foreground)]">{hint}</span> : null}
    </button>
  );
}

export type SketchUpTraySection = 'entity' | 'materials' | 'tags' | 'scenes' | 'outliner' | 'components';

export const TRAY_TABS: { id: SketchUpTraySection; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'entity', label: 'Entity Info', Icon: ListBulletIcon },
  { id: 'materials', label: 'Materials', Icon: SwatchIcon },
  { id: 'tags', label: 'Tags', Icon: TagIcon },
  { id: 'scenes', label: 'Scenes', Icon: PhotoIcon },
  { id: 'outliner', label: 'Outliner', Icon: ListBulletIcon },
  { id: 'components', label: 'Components', Icon: CubeIcon },
];
