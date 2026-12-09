import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowDownTrayIcon,
  BuildingOffice2Icon,
  ChevronDownIcon,
  Cog6ToothIcon,
  EllipsisHorizontalIcon,
  ViewColumnsIcon,
  ChatBubbleLeftEllipsisIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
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
import { toolKeysForProfile } from '../../../lib/keymaps';
import { activateEditorTool } from '../../../lib/activateEditorTool';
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

/** The primary rail and its additional tools share one set of actions. */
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
  { id: 'furnish', label: 'Components', hint: 'Shift+R', Icon: SuComponent },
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

type ToolbarMenu = 'tools' | 'draft' | 'edit' | 'build' | 'window' | 'outputs' | 'collaboration' | 'scenes' | null;

interface SketchUpToolbarProps {
  renderShell: (controls: ReactNode, rail: ReactNode) => ReactNode;
  sceneControls: ReactNode;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

export function SketchUpToolbar({ renderShell, sceneControls, inspectorOpen, onToggleInspector }: SketchUpToolbarProps) {
  const queryClient = useQueryClient();
  const captureSnapshot = useSavedDesignSnapshot();
  const navigate = useNavigate();
  const designId = useOptionalDesignId();
  const active = useWorkspace((s) => s.activeTool);
  const orbitNav = useWorkspace((s) => s.orbitNavActive);
  const viewMode = useWorkspace(s => s.viewMode);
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
  const setEditorLayout = useWorkspaceStore((s) => s.setEditorLayout);
  const setShortcutsOpen = useWorkspaceStore((s) => s.setShortcutsOpen);
  const togglePalette = useWorkspaceStore((s) => s.togglePalette);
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
  const railRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !railRef.current?.contains(target)) setOpenMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const root = menuRef.current?.contains(document.activeElement) ? menuRef.current
        : railRef.current?.contains(document.activeElement) ? railRef.current : null;
      if (!root) return;
      event.preventDefault();
      root.querySelector<HTMLButtonElement>('.lamna-menu-trigger[aria-expanded="true"]')?.focus();
      setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey, true);
    };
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

  const pickTool = activateEditorTool;

  const btnCls = (isActive: boolean) =>
    `flex size-8 min-w-7 shrink items-center justify-center rounded-md transition ${
      isActive
        ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)] ring-1 ring-[color:var(--primary)]/40'
        : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
    }`;

  const primaryIds: ReadonlySet<Tool> = new Set(['select', 'wall', 'move', 'rotate', 'measure', 'tile', 'furnish']);
  const toolTitle = (tool: Tool, label: string) => {
    const key = tool === 'tile' ? (keymap === 'sketchup' ? 'b' : undefined)
        : tool === 'furnish' && keymap === 'sketchup' ? 'Shift+R'
      : Object.entries(toolKeysForProfile(keymap)).find(([, value]) => value === tool)?.[0];
    return key ? `${label} (${key === ' ' ? 'Space' : key.length > 1 ? key : key.toUpperCase()})` : label;
  };
  const rail = (
    <nav className="lamna-tool-rail" aria-label="Design tools" data-tour="tool-rail">
      {SKETCHUP_TOOLS.filter(t => primaryIds.has(t.id)).map(t => (
        <button key={t.id} type="button" title={toolTitle(t.id, t.label)}
          aria-label={t.label} aria-pressed={t.id !== 'tile' && active === t.id && !orbitNav}
          onClick={() => t.id === 'tile' ? openPanel('materials') : pickTool(t.id)}
          className={btnCls(t.id !== 'tile' && active === t.id && !orbitNav)}>
          <t.Icon className="size-5" />
        </button>
      ))}
      <button type="button" title="Zoom extents" aria-label="Zoom extents"
        onClick={() => requestZoomExtents()} className={btnCls(false)}>
        <SuZoomExtents className="size-5" />
      </button>
      <div ref={railRef} className="lamna-tool-groups">
        <ToolbarMenuButton label="More tools" compactIcon={<EllipsisHorizontalIcon className="size-4" />}
          testId="sketchup-toolbar-more" active={openMenu === 'tools'}
          onClick={() => setOpenMenu(openMenu === 'tools' ? null : 'tools')} />
        {openMenu === 'tools' && <ToolbarMenu>
          {SKETCHUP_TOOLS.filter(t => !primaryIds.has(t.id)).map(t => (
            <ToolbarMenuAction key={t.id} label={t.label} icon={<t.Icon className="size-4" />}
              onClick={() => { closeMenu(); pickTool(t.id); }} />
          ))}
          {FREEFORM_TOOLS.filter(t => t.id !== 'draft-spline').map(t => (
            <ToolbarMenuAction key={t.id} label={t.label} icon={<t.Icon className="size-4" />}
              testId={`sketchup-freeform-${t.id}`} onClick={() => { closeMenu(); pickTool(t.id); }} />
          ))}
          <ToolbarMenuAction label="Orbit" hint="O" icon={<SuOrbit className="size-4" />} onClick={() => {
            closeMenu();
            if (viewMode !== '3d' && viewMode !== 'walkthrough') setViewMode('3d');
            setOrbitNavActive(true);
          }} />
          <ToolbarMenuAction label="Zoom window" icon={<SuZoomExtents className="size-4" />} onClick={() => {
            closeMenu();
            useWorkspaceStore.getState().setZoomWindowActive(true);
          }} />
          <ToolbarMenuAction label="Pan" icon={<SuPan className="size-4" />}
            onClick={() => { closeMenu(); pickTool('pan'); }} />
          <ToolbarMenuAction label="Hardware catalog" icon={<SuHinge className="size-4" />}
            testId="sketchup-hardware-catalog" onClick={openHardwareCatalogPanel} />
          <ToolbarMenuAction label="Pattern array" icon={<SuArray className="size-4" />}
            testId="sketchup-pattern-array" onClick={() => {
              closeMenu();
              railRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
              setArrayDialogOpen(true);
            }} />
          <ToolbarMenuAction label="Jaali wizard" icon={<SuJaali className="size-4" />}
            testId="sketchup-jaali" onClick={() => { closeMenu(); setJaaliOpen(true); }} />
        </ToolbarMenu>}
        <ToolbarMenuButton label="Draft" compactIcon={<SuLine className="size-4" />} active={openMenu === 'draft'}
          onClick={() => setOpenMenu(openMenu === 'draft' ? null : 'draft')} />
        {openMenu === 'draft' && <ToolbarMenu>
          {DRAFT_TOOLS.map(t => <ToolbarMenuAction key={t.id} label={t.label} testId={`sketchup-draft-${t.id}`} icon={<t.Icon className="size-4" />}
            onClick={() => { closeMenu(); pickTool(t.id); }} />)}
        </ToolbarMenu>}
        <ToolbarMenuButton
          label="Solid tools" compactIcon={<SuSubtract className="size-4" />}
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
          label="Build" compactIcon={<WrenchScrewdriverIcon className="size-4" />}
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
          label="Collaboration" compactIcon={<ShareIcon className="size-4" />}
          testId="sketchup-toolbar-collaboration"
          active={openMenu === 'collaboration'}
          onClick={() => setOpenMenu(openMenu === 'collaboration' ? null : 'collaboration')}
        />
        {openMenu === 'collaboration' ? (
          <ToolbarMenu>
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
    </nav>
  );

  const controls = (
    <div ref={menuRef} className="lamna-workspace-controls">
      <ViewModeSwitcher compact />
      <button type="button" className="lamna-header-action" title="Search commands (Ctrl+K)"
        aria-label="Search commands" data-tour="command-palette" onClick={() => togglePalette()}>
        <MagnifyingGlassIcon className="size-4" /><span className="lamna-action-label">Commands</span>
      </button>
      <button type="button" className="lamna-header-action" aria-label="Inspector"
        aria-expanded={inspectorOpen} data-tour="inspector" title={inspectorOpen ? 'Collapse tray' : 'Expand tray'} onClick={onToggleInspector}>
        <ViewColumnsIcon className="size-4" /><span className="lamna-action-label">Inspector</span>
      </button>
      <div className="relative">
        <ToolbarMenuButton label="Scenes" compactIcon={<PhotoIcon className="size-4" />} active={openMenu === 'scenes'}
          onClick={() => setOpenMenu(openMenu === 'scenes' ? null : 'scenes')} />
        {openMenu === 'scenes' && <ToolbarMenu align="right">{sceneControls}</ToolbarMenu>}
      </div>
      <div className="relative">
        <ToolbarMenuButton
          label="Settings" compactIcon={<Cog6ToothIcon className="size-4" />}
          testId="sketchup-toolbar-window"
          active={openMenu === 'window'}
          onClick={() => setOpenMenu(openMenu === 'window' ? null : 'window')}
        />
        {openMenu === 'window' ? (
          <ToolbarMenu align="right" wide>
            <p className="lamna-menu-heading">Workspace</p>
            <label className="flex items-center justify-between gap-3 px-2 py-1.5">
              Keymap
              <select value={keymap} aria-label="Keymap profile" className="ws-input text-xs"
                onChange={(e) => setKeymap(e.target.value as 'lamna' | 'sketchup', { preserveLayout: true })}>
                <option value="sketchup">SketchUp keys</option>
                <option value="lamna">Lamna keys</option>
              </select>
            </label>
            <ToolbarMenuAction label="Keyboard shortcuts" hint="?" onClick={() => { closeMenu(); setShortcutsOpen(true); }} />
            <ToolbarMenuAction label="Download keyboard shortcuts" hint="PDF" testId="download-shortcuts"
              icon={<ArrowDownTrayIcon className="size-3.5" />} onClick={() => { closeMenu(); downloadShortcutGuide(); }} />
            <ToolbarMenuAction label="Use staged layout" onClick={() => { closeMenu(); setEditorLayout('staged'); }} />
            <div className="px-2 py-1.5"><SalesModeToggle /></div>
            <DrawingPreferences />
            <p className="lamna-menu-heading">Project</p>
            <ToolbarMenuAction label="Site and drawing units" onClick={() => openDockPanel('world-site', { toggle: false })} />
            <ToolbarMenuAction label="Outliner" onClick={() => openDockPanel('outliner', { toggle: false })} />
            <ToolbarMenuAction label="Tags" onClick={() => openDockPanel('layers', { toggle: false })} />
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
      </div>
      <div className="relative">
        <ToolbarMenuButton
          label="Export" compactIcon={<ArrowDownTrayIcon className="size-4" />}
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
      </div>
    </div>
  );

  return <>
    {renderShell(controls, rail)}
    <PatternArrayDialog open={arrayDialogOpen} onClose={() => setArrayDialogOpen(false)} />
    <JaaliWizard open={jaaliOpen} onClose={() => setJaaliOpen(false)} />
    <CornerCabinetWizard open={cornerOpen} onClose={() => setCornerOpen(false)} />
  </>;
}

function DrawingPreferences() {
  const grid = useWorkspace(s => s.showGrid);
  const guides = useWorkspace(s => s.showSnapGuides);
  const dimensions = useWorkspace(s => s.showAutoDimensions);
  const toggleLayer = useWorkspaceStore(s => s.toggleLayer);
  return <>
    <p className="lamna-menu-heading">Drawing display</p>
    {([
      ['showGrid', 'Grid', grid],
      ['showSnapGuides', 'Snap guides', guides],
      ['showAutoDimensions', 'Automatic dimensions', dimensions],
    ] as const).map(([key, label, checked]) => (
      <label key={key} className="flex cursor-pointer items-center justify-between gap-3 px-2 py-1.5">
        {label}
        <input type="checkbox" checked={checked} onChange={() => toggleLayer(key)} />
      </label>
    ))}
  </>;
}

function ToolbarMenuButton({
  label,
  active,
  onClick,
  testId,
  compactIcon,
}: {
  label: string;
  active: boolean;
  compactIcon?: ReactNode;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={active}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`lamna-menu-trigger inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium transition ${
        active
          ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)] ring-1 ring-[color:var(--primary)]/40'
          : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
      }`}
    >
      {compactIcon}
      <span className="lamna-action-label">{label}</span>
      {!compactIcon && <ChevronDownIcon className="size-3" />}
    </button>
  );
}

function ToolbarMenu({
  children,
  align = 'left',
  wide = false,
}: {
  children: ReactNode;
  align?: 'left' | 'right';
  wide?: boolean;
}) {
  return (
    <div
      data-wide={wide || undefined}
      className={`lamna-toolbar-menu data-[wide=true]:min-w-[250px] absolute top-full z-50 mt-1 min-w-[200px] rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-1 text-xs shadow-[var(--ws-shadow-strong)] ${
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
