import { Activity, useState, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { SketchUpToolbar } from './SketchUpToolbar';
import { MeasurementHUD } from '../overlays/MeasurementHUD';
import './SketchUpLayout.css';
import { SceneTabs, SketchUpTray } from './SketchUpTray';
import { RenderCompareOverlay } from '../RenderCompareOverlay';
import { RenderSceneSlideshowHost } from '../RenderSceneSlideshow';
import {
  useWorkspace,
  useWorkspaceStore,
  DEFERRED_DOCK_PANELS,
  WIDE_PANEL_IDS,
  FIXED_TRAY_SECTIONS,
  type PanelId,
} from '../../../stores/workspace.store';
import { PanelHost } from '../dock/PanelHost';
import { BUILTIN_SWEEP_PROFILE_IDS } from '@lamna/parametric';
import { SalesFunnelStrip } from '../SalesFunnelStrip';
import { useSalesModeOn } from '../SalesModeToggle';

/** Panel ids already hosted as fixed sections inside {@link SketchUpTray}.
 *  The dock column must not double-render them. */
const TRAY_HOSTED_PANELS: ReadonlySet<PanelId> = new Set(Object.keys(FIXED_TRAY_SECTIONS) as PanelId[]);

/**
 * Right-side dock column for every panel that is not a fixed tray section and
 * not currently presented as a centered wide dialog. This is what makes
 * Sheets / Render / Lighting / Photometric / Interop / Mfg-rules (and the
 * rest of the registry) actually reachable in the SketchUp shell — the staged
 * DockManager that used to render these was retired without a replacement.
 */
function useOpenDockPanel() {
  const widePanel = useWorkspace((s) => s.widePanel);
  const panel = useWorkspace((s) => {
    if (!s.compactDockActive) return null;
    const slots = s.layout.slots;
    let best: { id: PanelId; order: number } | null = null;
    for (const key of Object.keys(slots) as PanelId[]) {
      const slot = slots[key];
      if (!slot?.visible) continue;
      if (slot.zone !== 'right') continue;
      if (TRAY_HOSTED_PANELS.has(key)) continue;
      if (DEFERRED_DOCK_PANELS.has(key)) continue;
      const order = slot.order ?? 0;
      if (!best || order >= best.order) best = { id: key, order };
    }
    return best?.id ?? null;
  });

  return panel && widePanel === panel && WIDE_PANEL_IDS.has(panel) ? null : panel;
}

function SketchUpDockColumn({ panelId }: { panelId: PanelId }) {
  return (
    <aside className="lamna-editor-dock" aria-label="Open panel dock" data-testid="sketchup-dock-column">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PanelHost panelId={panelId} />
      </div>
    </aside>
  );
}

type StudioTab = 'lighting' | 'render';

// One host keeps the working camera and lighting together when the tab changes.
function StudioTray({ tab, onClose }: { tab: StudioTab | null; onClose: () => void }) {
  const [lastTab, setLastTab] = useState(tab);
  if (tab && tab !== lastTab) setLastTab(tab);
  const active = tab ?? lastTab;
  if (!active) return null;
  return (
    <Activity mode={tab ? 'visible' : 'hidden'}>
      <aside id={`lamna-${active}-panel`} className="lamna-editor-dock lamna-studio-tray"
        aria-label={active === 'lighting' ? 'Lighting settings' : 'Render settings'}>
        <PanelHost panelId={active} onDismiss={onClose} />
      </aside>
    </Activity>
  );
}

interface SketchUpLayoutProps {
  topBar: (controls: ReactNode) => ReactNode;
  center: ReactNode;
}

/**
 * SketchUp shell: top toolbar + scene tabs, left Large-Tool-Set palette,
 * single large viewport, right Default Tray, bottom status bar (Phase A3).
 */
export function SketchUpLayout({ topBar, center }: SketchUpLayoutProps) {
  const salesOn = useSalesModeOn();
  const dockPanel = useOpenDockPanel();
  const presentMode = useWorkspace(s => s.presentMode);
  const trayCollapsed = useWorkspace(s => s.trayCollapsed);
  const openPanel = useWorkspaceStore(s => s.openPanel);
  const setTrayCollapsed = useWorkspaceStore(s => s.setTrayCollapsed);
  const studioTab = dockPanel === 'render' || dockPanel === 'lighting' ? dockPanel : null;
  const toggleStudio = (tab: StudioTab) => {
    setTrayCollapsed(true);
    openPanel(tab, { toggle: studioTab === tab });
  };
  const inspectorOpen = !trayCollapsed && !dockPanel;
  const toggleInspector = () => {
    if (inspectorOpen) setTrayCollapsed(true);
    else openPanel('inspector', { toggle: false });
  };

  return (
    <SketchUpToolbar sceneControls={<SceneTabs />}
      renderShell={(controls, rail) => (
        <div inert={presentMode} className="lamna-editor-shell flex w-full min-w-0 flex-col overflow-hidden bg-[color:var(--background)] text-[color:var(--foreground)]">
          {topBar(controls)}
          {salesOn ? (
            <div className="border-b border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1">
              <SalesFunnelStrip />
            </div>
          ) : null}
          <div className="lamna-editor-body relative flex min-h-0 min-w-0 flex-1">
            {rail}
            <main className="relative min-w-0 flex-1 overflow-hidden" data-testid="editor-canvas">
              {center}
              <RenderCompareOverlay />
              <RenderSceneSlideshowHost />
            </main>
            {!studioTab && (dockPanel ? <SketchUpDockColumn panelId={dockPanel} /> : <SketchUpTray />)}
            <StudioTray tab={studioTab} onClose={() => studioTab && toggleStudio(studioTab)} />
            <div className="lamna-inspector-rail">
              <button
                type="button"
                className="lamna-inspector-tab"
                data-tour="inspector"
                aria-expanded={inspectorOpen}
                aria-controls={inspectorOpen ? 'lamna-inspector-panel' : undefined}
                title={inspectorOpen ? 'Collapse tray' : 'Expand tray'}
                onClick={toggleInspector}
              >
                {inspectorOpen ? <ChevronRightIcon aria-hidden="true" /> : <ChevronLeftIcon aria-hidden="true" />}
                <span>Inspector</span>
              </button>
              {(['lighting', 'render'] as const).map(tab => {
                const open = studioTab === tab;
                return (
                  <button key={tab} type="button" className="lamna-inspector-tab"
                    data-testid={`${tab}-tray-tab`} aria-expanded={open}
                    aria-controls={open ? `lamna-${tab}-panel` : undefined}
                    title={`${open ? 'Collapse' : 'Open'} ${tab} tray`}
                    onClick={() => toggleStudio(tab)}>
                    {open ? <ChevronRightIcon aria-hidden="true" /> : <ChevronLeftIcon aria-hidden="true" />}
                    <span>{tab === 'lighting' ? 'Lighting' : 'Render'}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <SketchUpStatusBar />
        </div>
      )} />
  );
}

const TOOL_STATUS_HINTS: Record<string, string> = {
  select: 'Select objects. Drag for marquee. Esc to deselect.',
  wall: 'Click to start a wall, click again to end. Type a length + Enter for an exact wall.',
  move: 'Pick a point and aim. Type a distance + Enter for precision. Use the view buttons to change views after a move.',
  rotate: 'Select a cabinet. Click the pivot, a reference point and the final angle, or type an angle and press Enter.',
  scale: 'Drag a handle to scale. Parametric cabinets resize via Entity Info.',
  massing: 'Click a face in 3D and drag to push/pull.',
  measure: 'Click two points to measure. In 3D, hover near a corner to snap.',
  tile: 'Click each corner of the tiled area, then click the first corner to finish.',
  furnish: 'Pick a component from the tray and place it on the plan.',
  sweep: 'Click points for a moulding path; click start to close. Turn mode: center then radius.',
  pan: 'Drag to pan the view (or hold middle mouse + Shift).',
  'sketch-3d': 'Sketch on face. Select a 3D face and draw the chosen shape.',
  angular: 'Angular dimension. Pick the two directions to measure.',
  'draft-polyline': 'Polyline. Click to add vertices.',
  'draft-arc': 'Arc. Pick the start and end, then set the curve.',
  column: 'Column. Click the plan to place a column.',
  offset: 'Offset. Choose the draft geometry and the offset side.',
};

function SketchUpStatusBar() {
  const activeTool = useWorkspace((s) => s.activeTool);
  const orbitNav = useWorkspace((s) => s.orbitNavActive);
  const zoomDrag = useWorkspace(s => s.zoomDragActive);
  const orbitFpsHud = useWorkspace((s) => s.orbitFpsHud);
  const viewMode = useWorkspace((s) => s.viewMode);
  const sweepMode = useWorkspace((s) => s.sweepMode);
  const sweepProfileId = useWorkspace((s) => s.sweepProfileId);
  const sweepProfileSizeMm = useWorkspace((s) => s.sweepProfileSizeMm);
  const setSweepMode = useWorkspaceStore((s) => s.setSweepMode);
  const setSweepProfileId = useWorkspaceStore((s) => s.setSweepProfileId);
  const setSweepProfileSizeMm = useWorkspaceStore((s) => s.setSweepProfileSizeMm);
  const hint = zoomDrag ? 'Drag up or down to zoom. Esc exits Zoom.' : orbitNav
    ? 'Drag to orbit. Middle mouse always orbits; Shift+middle pans.'
    : viewMode === "3d" && (activeTool === "move" || activeTool === "rotate")
      ? "Drag the 3D handles. Switch to Plan for typed distances or angles."
      : TOOL_STATUS_HINTS[activeTool] ?? activeTool.replaceAll('-', ' ') + ' active. Esc cancels the tool.';

  return (
    <div className="lamna-editor-status border-t border-[color:var(--border)] bg-[color:var(--card)] text-[color:var(--muted-foreground)]" data-testid="editor-status">
      <span className="lamna-tool-hint truncate" title={hint}>{hint}</span>
      {activeTool === 'sweep' && !orbitNav ? (
        <div className="lamna-sweep-options flex shrink-0 items-center gap-2">
          <div className="flex rounded border border-[color:var(--border)] overflow-hidden">
            <button
              type="button"
              onClick={() => setSweepMode('path')}
              className={`px-2 py-0.5 text-[10px] ${sweepMode === 'path' ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)]' : ''}`}
            >
              Follow Me
            </button>
            <button
              type="button"
              onClick={() => setSweepMode('lathe')}
              className={`px-2 py-0.5 text-[10px] ${sweepMode === 'lathe' ? 'bg-[color:var(--primary)]/15 text-[color:var(--primary)]' : ''}`}
            >
              Turn
            </button>
          </div>
          <select
            value={sweepProfileId}
            onChange={(e) => setSweepProfileId(e.target.value)}
            className="rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1 py-0.5 text-[10px]"
            aria-label="Sweep profile"
          >
            {BUILTIN_SWEEP_PROFILE_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[10px]">
            <span>Size</span>
            <input
              type="number"
              min={5}
              max={500}
              value={sweepProfileSizeMm}
              onChange={(e) => setSweepProfileSizeMm(Number(e.target.value) || 40)}
              className="w-14 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1 py-0.5 font-mono"
            />
            <span>mm</span>
          </label>
        </div>
      ) : null}
      {viewMode !== 'plan' && orbitFpsHud ? (
        <span
          className={`lamna-orbit-fps shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] ${
            orbitFpsHud.tier === 'ok'
              ? 'border-emerald-400/60 text-emerald-800 dark:text-emerald-200'
              : orbitFpsHud.tier === 'warn'
                ? 'border-amber-400/60 text-amber-900 dark:text-amber-100'
                : 'border-red-400/60 text-red-900 dark:text-red-100'
          }`}
          data-testid="viewport-orbit-fps"
          title={`Heuristic target ≥${orbitFpsHud.targetFps} FPS on this model size`}
        >
          Orbit {orbitFpsHud.fps} FPS
        </span>
      ) : null}
      <MeasurementHUD inline />
    </div>
  );
}
