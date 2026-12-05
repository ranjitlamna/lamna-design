import type { ReactNode } from 'react';
import { SketchUpToolbar } from './SketchUpToolbar';
import { SketchUpToolPalette } from './SketchUpToolPalette';
import { SceneTabs } from './SketchUpTray';
import { SketchUpTray } from './SketchUpTray';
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
function SketchUpDockColumn() {
  const widePanel = useWorkspace((s) => s.widePanel);
  const activeDockPanel = useWorkspace((s) => {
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

  if (!activeDockPanel) return null;
  // Wide panels in dialog presentation are rendered by WidePanelDialog.
  if (widePanel === activeDockPanel && WIDE_PANEL_IDS.has(activeDockPanel)) return null;

  return (
    <aside
      className="flex min-h-0 flex-col border-l border-[color:var(--border)] bg-[color:var(--card)]"
      style={{ width: 380 }}
      aria-label="Open panel dock"
      data-testid="sketchup-dock-column"
    >
      <div className="flex-1 min-h-0 overflow-y-auto">
        <PanelHost panelId={activeDockPanel} />
      </div>
    </aside>
  );
}

interface SketchUpLayoutProps {
  topBar: ReactNode;
  center: ReactNode;
}

/**
 * SketchUp shell: top toolbar + scene tabs, left Large-Tool-Set palette,
 * single large viewport, right Default Tray, bottom status bar (Phase A3).
 */
export function SketchUpLayout({ topBar, center }: SketchUpLayoutProps) {
  const salesOn = useSalesModeOn();
  return (
    <div className="flex h-screen w-full min-w-0 flex-col overflow-hidden bg-[color:var(--background)] text-[color:var(--foreground)]">
      {topBar}
      <SketchUpToolbar />
      {salesOn ? (
        <div className="border-b border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1">
          <SalesFunnelStrip />
        </div>
      ) : null}
      <SceneTabs />
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <SketchUpToolPalette />
        <main className="relative flex-1 min-w-0">
          {center}
          <RenderCompareOverlay />
          <RenderSceneSlideshowHost />
        </main>
        <SketchUpDockColumn />
        <SketchUpTray />
      </div>
      <SketchUpStatusBar />
    </div>
  );
}

const TOOL_STATUS_HINTS: Record<string, string> = {
  select: 'Select objects. Drag for marquee. Esc to deselect.',
  wall: 'Click to start a wall, click again to end. Type a length + Enter for an exact wall.',
  move: 'Pick an object, move it, click to drop. Type a distance + Enter for an exact move.',
  rotate: 'Drag the protractor to rotate. Type an angle + Enter for an exact rotation.',
  scale: 'Drag a handle to scale. Parametric cabinets resize via Entity Info.',
  massing: 'Click a face in 3D and drag to push/pull.',
  measure: 'Click two points to measure. In 3D, hover near a corner to snap.',
  tile: 'Click each corner of the tiled area, then click the first corner to finish.',
  furnish: 'Pick a component from the tray and place it on the plan.',
  sweep: 'Click points for a moulding path; click start to close. Turn mode: center then radius.',
  pan: 'Drag to pan the view (or hold middle mouse + Shift).',
};

function SketchUpStatusBar() {
  const activeTool = useWorkspace((s) => s.activeTool);
  const orbitNav = useWorkspace((s) => s.orbitNavActive);
  const orbitFpsHud = useWorkspace((s) => s.orbitFpsHud);
  const viewMode = useWorkspace((s) => s.viewMode);
  const inferHint = useWorkspace((s) => s.hudSnapTarget);
  const keymap = useWorkspace((s) => s.keymap);
  const sweepMode = useWorkspace((s) => s.sweepMode);
  const sweepProfileId = useWorkspace((s) => s.sweepProfileId);
  const sweepProfileSizeMm = useWorkspace((s) => s.sweepProfileSizeMm);
  const setSweepMode = useWorkspaceStore((s) => s.setSweepMode);
  const setSweepProfileId = useWorkspaceStore((s) => s.setSweepProfileId);
  const setSweepProfileSizeMm = useWorkspaceStore((s) => s.setSweepProfileSizeMm);
  const hint = orbitNav
    ? 'Drag to orbit. Middle mouse always orbits; Shift+middle pans.'
    : TOOL_STATUS_HINTS[activeTool] ?? 'Pick a tool from the palette to start.';

  return (
    <div className="flex h-7 min-w-0 shrink-0 items-center gap-3 overflow-hidden border-t border-[color:var(--border)] bg-[color:var(--card)] px-3 text-[11px] text-[color:var(--muted-foreground)]">
      <span className="truncate">{hint}</span>
      {inferHint && !orbitNav ? (
        <span
          className="shrink-0 font-medium text-[color:var(--primary)]"
          data-testid="sketchup-status-inference"
        >
          ⌖ {inferHint}
        </span>
      ) : null}
      {activeTool === 'sweep' && !orbitNav ? (
        <div className="flex shrink-0 items-center gap-2">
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
          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] ${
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
      <span className="ml-auto shrink-0 font-medium uppercase tracking-wide">
        {keymap === 'sketchup' ? 'SketchUp keys' : 'Lamna keys'}
      </span>
      <span className="shrink-0 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-0.5 font-mono text-[10px]">
        Measurements ⌨
      </span>
    </div>
  );
}
