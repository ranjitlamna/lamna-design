import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowDownTrayIcon,
  BuildingOffice2Icon,
  ChevronDownIcon,
  ChatBubbleLeftEllipsisIcon,
  ListBulletIcon,
  PaintBrushIcon,
  PhotoIcon,
  PresentationChartLineIcon,
  RectangleStackIcon,
  ShareIcon,
  SquaresPlusIcon,
  SwatchIcon,
  TagIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import {
  SuArc,
  SuArc2,
  SuArea,
  SuArray,
  SuComponent,
  SuDimension,
  SuDoor,
  SuExtend,
  SuFillet,
  SuFollowMe,
  SuFreehand,
  SuHatch,
  SuHinge,
  SuJaali,
  SuLeader,
  SuLine,
  SuMove,
  SuOffset,
  SuOrbit,
  SuPaint,
  SuPan,
  SuPolyline,
  SuProtractor,
  SuPushPull,
  SuRotate,
  SuScale,
  SuSelect,
  SuSketchFace,
  SuSpline,
  SuSubtract,
  SuTape,
  SuTrim,
  SuWindow,
  SuZoomExtents,
} from './sketchupIcons';
import { useWorkspace, useWorkspaceStore, type Tool } from '../../../stores/workspace.store';
import { ViewModeSwitcher } from '../ViewModeSwitcher';
import { sanitizeToolForView } from '../../../lib/toolContext';
import { runCsgBooleanFromSelection, runCsgBatchSubtractFromSelection } from '../../../lib/csgSelection';
import { openHardwareCatalog } from '../../../lib/catalogFocus';
import { runClientRenderFlow } from '../../../lib/clientRenderFlow';
import { ClientPresentationWorktopError, enqueueClientRender } from '../../../lib/clientRenderOneClick';
import { formatUserFacingError } from '../../../lib/apiErrors';
import { useSavedDesignSnapshot } from '../../../hooks/useSavedDesignSnapshot';
import { useRenderCredits, useRenderWorkerHealth } from '../../../hooks/useRender';
import { PatternArrayDialog } from '../PatternArrayDialog';
import { JaaliWizard } from '../JaaliWizard';
import { CornerCabinetWizard } from '../CornerCabinetWizard';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesignStore } from '../../../stores/design.store';
import { resolveModuleInDesign } from '../../../lib/resolveModuleSelection';
import { swapRunModuleWidth } from '../../../lib/kitchenRunKit';
import { dispatchKitchenRunPlaced, modulesForKitchenRunCommit, placeKitchenRunInRoom } from '../../../lib/placeKitchenRun';
import { SalesModeToggle } from '../SalesModeToggle';
import { downloadShortcutGuide } from '../../../lib/shortcutGuide';
import { closedRoomBoundary } from '@lamna/parametric';
import { insetRoomRing } from '../../../lib/geometry';
import { tileFloorPolygon } from '../../floor-plan/tools/TileTool';

/** "Getting Started"-style top toolbar tools (the left palette repeats them). */
const SKETCHUP_TOOLS: { id: Tool; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'select', label: 'Select', hint: 'Space', Icon: SuSelect },
  { id: 'wall', label: 'Line (wall)', hint: 'L', Icon: SuLine },
  { id: 'arc-wall', label: 'Arc wall', hint: '3-pt', Icon: SuArc },
  { id: 'move', label: 'Move', hint: 'M', Icon: SuMove },
  { id: 'rotate', label: 'Rotate', hint: 'Q', Icon: SuRotate },
  { id: 'scale', label: 'Scale', hint: 'S', Icon: SuScale },
  { id: 'massing', label: 'Push/Pull', hint: 'P', Icon: SuPushPull },
  { id: 'measure', label: 'Tape measure', hint: 'T', Icon: SuTape },
  { id: 'tile', label: 'Paint', hint: 'B', Icon: SuPaint },
  { id: 'furnish', label: 'Components', hint: 'R', Icon: SuComponent },
];

/** Freeform modeling — Track F discoverability (rev 15 P0.4). */
const FREEFORM_TOOLS: { id: Tool; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'sweep', label: 'Follow Me (sweep)', hint: 'F', Icon: SuFollowMe },
  { id: 'sketch-3d', label: 'Sketch on face', hint: '3D face', Icon: SuSketchFace },
  { id: 'draft-spline', label: 'Spline', hint: 'U', Icon: SuFreehand },
];

/** Openings + CAD drafting tools — previously palette/shortcut-only. */
const DRAFT_TOOLS: { id: Tool; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'door', label: 'Door', hint: 'D', Icon: SuDoor },
  { id: 'window', label: 'Window', hint: 'N', Icon: SuWindow },
  { id: 'draft-polyline', label: 'Polyline', hint: 'P / A', Icon: SuPolyline },
  { id: 'draft-spline', label: 'Spline (curves)', hint: 'U', Icon: SuSpline },
  { id: 'offset', label: 'Offset', hint: 'J', Icon: SuOffset },
  { id: 'fillet', label: 'Fillet', hint: 'R', Icon: SuFillet },
  { id: 'trim', label: 'Trim', hint: 'X', Icon: SuTrim },
  { id: 'extend', label: 'Extend', hint: '', Icon: SuExtend },
  { id: 'draft-arc', label: 'Arc', hint: 'A', Icon: SuArc2 },
  { id: 'leader', label: 'Leader', hint: '', Icon: SuLeader },
  { id: 'area-tag', label: 'Area tag', hint: '', Icon: SuArea },
  { id: 'hatch', label: 'Hatch', hint: 'H', Icon: SuHatch },
  { id: 'dimension', label: 'Dimension', hint: 'D dim', Icon: SuDimension },
  { id: 'angular', label: 'Angular dim', hint: 'A', Icon: SuProtractor },
];

type ToolbarMenu = 'draft' | 'edit' | 'build' | 'window' | 'outputs' | 'collaboration' | null;

export function SketchUpToolbar() {
  const queryClient = useQueryClient();
  const captureSnapshot = useSavedDesignSnapshot();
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
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const designState = useDesignStore((s) => s.state);
  const updateModule = useDesignStore((s) => s.updateModule);
  const addModule = useDesignStore((s) => s.addModule);
  const keymap = useWorkspace((s) => s.keymap);
  const setKeymap = useWorkspaceStore((s) => s.setKeymap);
  const [openMenu, setOpenMenu] = useState<ToolbarMenu>(null);
  const [arrayDialogOpen, setArrayDialogOpen] = useState(false);
  const [jaaliOpen, setJaaliOpen] = useState(false);
  const [cornerOpen, setCornerOpen] = useState(false);
  const renderHealth = useRenderWorkerHealth();
  const photorealReady = renderHealth.data?.photorealReady === true;
  const renderCredits = useRenderCredits().data;
  const enhanceReady = renderCredits?.aiEnhanceReady === true;
  const hdPrice = (engine: 'eevee' | 'cycles-gpu') => {
    const price = renderCredits?.pricing.stillHdByEngine?.[engine] ?? renderCredits?.pricing.stillHd;
    return price == null ? '' : price === 0 ? ' · free' : ` · ${price} cr`;
  };
  const [clientRenderBusy, setClientRenderBusy] = useState(false);
  const [aiRenderBusy, setAiRenderBusy] = useState(false);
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

  const expandTraySection = (section: SketchUpTraySection) => {
    closeMenu();
    const st = useWorkspaceStore.getState();
    if (st.trayCollapsed) st.setTrayCollapsed(false);
    if (!st.trayOpenSections.includes(section)) st.toggleTraySection(section);
  };

  const goManufacturing = () => {
    closeMenu();
    if (designId) navigate(`/manufacturing/${designId}`);
  };

  const openPublishToFactory = () => {
    closeMenu();
    openDockPanel('outputs-hub', { toggle: false });
  };

  const runAiRender = (intent: 'preview' | 'enhance' = 'preview') => {
    closeMenu();
    if (!designId) {
      toast.error('Save the design before rendering.');
      return;
    }
    setAiRenderBusy(true);
    void runClientRenderFlow({
      designId,
      requestZoomExtents,
      setViewMode,
      intent,
    })
      .then(({ job, statusLine }) => {
        toast.success(statusLine || `Preview started (${job.id.slice(0, 8)}…)`);
        openDockPanel('render', { toggle: false });
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Preview failed');
      })
      .finally(() => setAiRenderBusy(false));
  };

  const runHdStill = (presentation: boolean) => {
    closeMenu();
    if (clientRenderBusy) return;
    if (!designId) {
      toast.error('Save the design before rendering.');
      return;
    }
    setClientRenderBusy(true);
    void enqueueClientRender({
      designId,
      captureSnapshot,
      setViewMode,
      ...(presentation && { photograph: true, keepVerticals: true, clientPresentation: true }),
    })
      .then((job) => {
        toast.success(`HD still queued — job ${job.id.slice(-8)}`);
        void queryClient.invalidateQueries({ queryKey: ['render-credits'] });
        void queryClient.invalidateQueries({ queryKey: ['render-jobs', designId] });
        openDockPanel('render', { toggle: false });
      })
      .catch((err) => {
        if (err instanceof ClientPresentationWorktopError) openDockPanel('render', { toggle: false });
        toast.error(formatUserFacingError(err, 'Render enqueue failed'));
      })
      .finally(() => setClientRenderBusy(false));
  };

  const openHardwareCatalogPanel = () => {
    closeMenu();
    openHardwareCatalog();
    openDockPanel('catalog', { toggle: false });
    pickTool('furnish');
  };

  const swapSelectedRunWidth = (newWidthMm: number) => {
    closeMenu();
    const resolved = resolveModuleInDesign(designState, selectedModuleId);
    if (!resolved) {
      toast.error('Select a cabinet on the plan or in the outliner first.');
      return;
    }
    const patches = swapRunModuleWidth(resolved.room, resolved.module.id, newWidthMm);
    if (!patches) {
      toast.error('Select a module in a wall run (2+ adjacent cabinets).');
      return;
    }
    for (const p of patches) {
      updateModule(resolved.room.id, p.id, {
        x: p.x,
        y: p.y,
        ...(p.width != null ? { width: p.width } : {}),
        ...(p.orientation != null ? { orientation: p.orientation } : {}),
      });
    }
    toast.success(`Run width ${newWidthMm} mm — gaps rebalanced`);
  };

  const placeFullKitchenRun = () => {
    closeMenu();
    if (!selectedRoomId) {
      toast.error('Select a room first');
      return;
    }
    const room = designState.rooms.find((r) => r.id === selectedRoomId);
    if (!room) return;
    const result = placeKitchenRunInRoom(room, designState.kwPrefs);
    if (!result) {
      toast.error(room.walls.length ? 'No kitchen run fits the available wall space. Check cabinet widths, openings and existing units.' : 'Draw a wall to place a kitchen run.');
      return;
    }
    const modules = modulesForKitchenRunCommit(result);
    if (!modules) return;
    for (const mod of modules) addModule(selectedRoomId, mod);
    dispatchKitchenRunPlaced();
    toast.success(`Kitchen run: ${result.summary}`);
  };

  const pickTool = (tool: Tool) => {
    // Plan-only tools (wall, measure, furnish…) need a plan canvas — flip
    // pure-3D view to split so the tool is immediately usable.
    if (sanitizeToolForView(tool, viewMode) !== tool) setViewMode('split');
    setOrbitNavActive(false);
    setTool(tool);
  };

  const btnCls = (isActive: boolean) =>
    `flex size-8 min-w-7 shrink items-center justify-center rounded-md transition ${
      isActive
        ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)] ring-1 ring-[color:var(--primary)]/40'
        : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
    }`;

  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1">
      <div className="flex flex-1 flex-wrap items-center gap-1">
      {SKETCHUP_TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          title={`${t.label} (${t.hint})`}
          onClick={() => t.id === 'tile' ? openPanel('materials') : pickTool(t.id)}
          className={btnCls(active === t.id && !orbitNav)}
        >
          <t.Icon className="size-5" />
        </button>
      ))}
      <div className="mx-1 h-5 w-px bg-[color:var(--border)]" />
      {FREEFORM_TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          title={`${t.label} (${t.hint})`}
          data-testid={`sketchup-freeform-${t.id}`}
          onClick={() => t.id === 'tile' ? openPanel('materials') : pickTool(t.id)}
          className={btnCls(active === t.id && !orbitNav)}
        >
          <t.Icon className="size-5" />
        </button>
      ))}
      <button
        type="button"
        title="Boolean subtract (2 solids selected)"
        data-testid="sketchup-freeform-subtract"
        onClick={() => runCsgBooleanFromSelection('subtract')}
        className={btnCls(false)}
      >
        <SuSubtract className="size-5" />
      </button>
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
        <SuOrbit className="size-5" />
      </button>
      <button type="button" title="Pan (H)" onClick={() => pickTool('pan')} className={btnCls(active === 'pan' && !orbitNav)}>
        <SuPan className="size-5" />
      </button>
      <button
        type="button"
        title="Zoom extents (Z / Shift+Z drag-zoom)"
        onClick={() => requestZoomExtents()}
        className={btnCls(false)}
      >
        <SuZoomExtents className="size-5" />
      </button>
      <button
        type="button"
        title="Hardware catalog (Blum, Hettich, …)"
        data-testid="sketchup-hardware-catalog"
        onClick={openHardwareCatalogPanel}
        className={btnCls(false)}
      >
        <SuHinge className="size-5" />
      </button>
      <div className="mx-1 h-5 w-px bg-[color:var(--border)]" />
      <button
        type="button"
        title="Pattern array (grid / radial)"
        data-testid="sketchup-pattern-array"
        onClick={() => setArrayDialogOpen(true)}
        className={btnCls(false)}
      >
        <SuArray className="size-5" />
      </button>
      <button
        type="button"
        title="Jaali wizard (fretwork macro)"
        data-testid="sketchup-jaali"
        onClick={() => setJaaliOpen(true)}
        className={btnCls(false)}
      >
        <SuJaali className="size-5" />
      </button>
      <div ref={menuRef} className="relative flex flex-wrap items-center gap-0.5">
        <ToolbarMenuButton label="Draft" active={openMenu === 'draft'}
          onClick={() => setOpenMenu(openMenu === 'draft' ? null : 'draft')} />
        {openMenu === 'draft' && <ToolbarMenu>
          {DRAFT_TOOLS.map(t => <ToolbarMenuAction key={t.id} label={t.label} testId={`sketchup-draft-${t.id}`} icon={<t.Icon className="size-4" />}
            onClick={() => { closeMenu(); pickTool(t.id); }} />)}
        </ToolbarMenu>}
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
          label="Window"
          testId="sketchup-toolbar-window"
          active={openMenu === 'window'}
          onClick={() => setOpenMenu(openMenu === 'window' ? null : 'window')}
        />
        {openMenu === 'window' ? (
          <ToolbarMenu>
            <ToolbarMenuAction
              icon={<BuildingOffice2Icon className="size-3.5" />}
              label="Rooms"
              hint="add · rename"
              testId="sketchup-rooms-panel"
              onClick={() => openDockPanel('rooms', { toggle: false })}
            />
            <ToolbarMenuAction
              label="Lighting"
              hint="fixtures · daylight"
              testId="sketchup-lighting-panel"
              onClick={() => openDockPanel('lighting', { toggle: false })}
            />
            <ToolbarMenuAction
              icon={<BuildingOffice2Icon className="size-3.5" />}
              label="Floors"
              hint="slab · height"
              testId="sketchup-floors-panel"
              onClick={() => openDockPanel('floors')}
            />
            <ToolbarMenuAction
              icon={<BuildingOffice2Icon className="size-3.5" />}
              label="Buildings"
              hint="clone · move"
              testId="sketchup-buildings-panel"
              onClick={() => openDockPanel('buildings')}
            />
            <ToolbarMenuAction
              icon={<SwatchIcon className="size-3.5" />}
              label="Materials"
              hint="albedo"
              testId="sketchup-materials-panel"
              onClick={() => expandTraySection('materials')}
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
            <ToolbarMenuAction
              icon={<SquaresPlusIcon className="size-3.5" />}
              label="Place kitchen run"
              hint="tall + bases + appliance + wall + loft"
              testId="sketchup-place-kitchen-run"
              onClick={placeFullKitchenRun}
            />
            <ToolbarMenuAction
              label="Worktop"
              hint="click a base cabinet run"
              testId="sketchup-worktop"
              onClick={() => { closeMenu(); pickTool('worktop'); }}
            />
            <ToolbarMenuAction
              label="Tile room floor"
              hint="use inside wall faces"
              testId="sketchup-tile-room"
              onClick={() => {
                closeMenu();
                const room = designState.rooms.find(r => r.id === selectedRoomId);
                if (!room) return;
                if (room.floorTilings?.length) return toast.info('This room already has a tiled zone. Select it to edit the layout.');
                const ring = closedRoomBoundary(room);
                if (!ring || ring.length > 64 || room.walls.some(w => w.shape === 'arc')) {
                  return toast.info('Use Floor tiling to draw the boundary for this room.');
                }
                tileFloorPolygon(room.id, insetRoomRing(ring.map(([x, y]) => ({ x, y })), room.walls));
                toast.success('Room floor tiled');
              }}
            />
            <ToolbarMenuAction
              label="Floor tiling"
              hint="draw tile boundary"
              testId="sketchup-floor-tiling"
              onClick={() => { closeMenu(); pickTool('tile'); }}
            />
            <ToolbarMenuAction
              label="Corner cabinet wizard"
              hint="L-shape blind / magic / lazy"
              testId="sketchup-corner-cabinet-wizard"
              onClick={() => {
                closeMenu();
                setCornerOpen(true);
              }}
            />
            <ToolbarMenuAction
              label="Swap run → 450 mm"
              hint="rebalance gaps"
              testId="sketchup-swap-run-450"
              onClick={() => swapSelectedRunWidth(450)}
            />
            <ToolbarMenuAction
              label="Swap run → 600 mm"
              hint="rebalance gaps"
              testId="sketchup-swap-run-600"
              onClick={() => swapSelectedRunWidth(600)}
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
            {renderHealth.isPending ? (
              <div role="status" className="px-2 py-1.5 text-xs text-[color:var(--muted-foreground)]">Checking render worker…</div>
            ) : (
              <>
                {photorealReady ? (
                  <>
                    <ToolbarMenuAction
                      icon={<PaintBrushIcon className="size-3.5" />}
                      label="Client presentation"
                      hint={`HD Cycles${hdPrice('cycles-gpu')}`}
                      testId="sketchup-client-render"
                      onClick={() => runHdStill(true)}
                    />
                    <ToolbarMenuAction
                      icon={<PhotoIcon className="size-3.5" />}
                      label="Draft still"
                      hint={`HD EEVEE${hdPrice('eevee')}`}
                      testId="sketchup-draft-render"
                      onClick={() => runHdStill(false)}
                    />
                  </>
                ) : (
                  <ToolbarMenuAction
                    icon={<PaintBrushIcon className="size-3.5" />}
                    label="Preview"
                    hint="viewport grab · not AI"
                    testId="sketchup-client-render"
                    onClick={runAiRender}
                  />
                )}
                <ToolbarMenuAction
                  icon={<PaintBrushIcon className="size-3.5" />}
                  label={enhanceReady ? 'AI enhance' : photorealReady ? 'Preview' : 'Render panel'}
                  hint={
                    enhanceReady
                      ? 'real provider · credits'
                      : photorealReady
                        ? 'viewport grab · not AI'
                        : 'open the render panel'
                  }
                  testId="sketchup-ai-render"
                  onClick={() => {
                    if (enhanceReady) runAiRender('enhance');
                    else if (photorealReady) runAiRender('preview');
                    else {
                      closeMenu();
                      openDockPanel('render', { toggle: false });
                    }
                  }}
                />
                {photorealReady ? null : (
                  <ToolbarMenuAction
                    icon={<PaintBrushIcon className="size-3.5" />}
                    label="Queue HD still"
                    hint="Blender, or CPU preview"
                    testId="sketchup-eevee-render"
                    onClick={() => runHdStill(false)}
                  />
                )}
              </>
            )}
            <ToolbarMenuAction
              icon={<PhotoIcon className="size-3.5" />}
              label="Render settings"
              hint="camera, lighting and engine"
              testId="sketchup-render-settings"
              onClick={() => openDockPanel('render', { toggle: false })}
            />
            <ToolbarMenuAction
              icon={<RectangleStackIcon className="size-3.5" />}
              label="Outputs hub"
              onClick={() => openDockPanel('outputs-hub', { toggle: false })}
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
      </div>
      <div className="ml-auto flex items-center gap-2">
        <SalesModeToggle />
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
        <button
          type="button"
          data-testid="download-shortcuts"
          onClick={downloadShortcutGuide}
          className="inline-flex items-center gap-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1.5 py-1 text-[10px] hover:bg-[color:var(--muted)]"
          title="Download Lamna and SketchUp shortcut PDF"
        >
          <ArrowDownTrayIcon className="size-3.5" />
          Shortcuts
        </button>
      </div>
      <PatternArrayDialog open={arrayDialogOpen} onClose={() => setArrayDialogOpen(false)} />
      <JaaliWizard open={jaaliOpen} onClose={() => setJaaliOpen(false)} />
      <CornerCabinetWizard open={cornerOpen} onClose={() => setCornerOpen(false)} />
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

export type SketchUpTraySection = 'construction' | 'fronts' | 'geometry' | 'entity' | 'materials' | 'tags' | 'scenes' | 'outliner' | 'components';

export const TRAY_TABS: { id: SketchUpTraySection; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'entity', label: 'Entity Info', Icon: ListBulletIcon },
  { id: 'construction', label: 'Construction', Icon: SuComponent },
  { id: 'fronts', label: 'Fronts & Hardware', Icon: ListBulletIcon },
  { id: 'materials', label: 'Materials', Icon: SwatchIcon },
  { id: 'geometry', label: 'Geometry & Position', Icon: SuComponent },
  { id: 'tags', label: 'Tags', Icon: TagIcon },
  { id: 'scenes', label: 'Scenes', Icon: PhotoIcon },
  { id: 'outliner', label: 'Outliner', Icon: ListBulletIcon },
  { id: 'components', label: 'Components', Icon: SuComponent },
];
