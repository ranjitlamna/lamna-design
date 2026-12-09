import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { FloorPlan } from '../floor-plan/FloorPlan';
import { useWorkspace, useWorkspaceStore } from '../../stores/workspace.store';
import { SiteWelcomeCard } from './panels/SiteWelcomeCard';
import { MeasurementHUD } from './overlays/MeasurementHUD';
import { MultiViewportSplit, MultiViewportTriple } from './MultiViewport';

const Preview3D = lazy(() =>
  import('../preview3d/Preview3D').then((m) => ({ default: m.Preview3D }))
);
const ElevationView = lazy(() =>
  import('../preview3d/ElevationView').then((m) => ({ default: m.ElevationView }))
);
const SectionView = lazy(() =>
  import('../preview3d/SectionView').then((m) => ({ default: m.SectionView }))
);

/**
 * Switches between the available view modes (plan / 3d / split / elevation /
 * quad) and hosts the modeling stage. Each pane is responsible for its own
 * size measurement.
 */
export function CenterStage({ floatingMeasurements = true }: { floatingMeasurements?: boolean }) {
  const view = useWorkspace((s) => s.viewMode);

  return (
    <div className="relative h-full w-full bg-[color:var(--ws-canvas)]">
      <SiteWelcomeCard />
      {view === 'plan' && (
        <Pane>
          <CanvasFrame>{(w, h) => <FloorPlan width={w} height={h} />}</CanvasFrame>
        </Pane>
      )}
      {view === '3d' && (
        <Pane dark>
          <Suspense fallback={<LoadingState label="Loading 3D…" />}>
            <Preview3D />
          </Suspense>
          <DaylightHUD />
          <XrLaunchButton />
        </Pane>
      )}
      {view === 'split' && (
        <MultiViewportSplit
          left={<CanvasFrame>{(w, h) => <FloorPlan width={w} height={h} />}</CanvasFrame>}
          right={
            <Suspense fallback={<LoadingState label="Loading 3D…" />}>
              <Preview3D />
            </Suspense>
          }
        />
      )}
      {view === 'split-pe' && (
        <MultiViewportSplit
          left={<CanvasFrame>{(w, h) => <FloorPlan width={w} height={h} />}</CanvasFrame>}
          right={
            <Suspense fallback={<LoadingState label="Loading elevation…" />}>
              <ElevationView />
            </Suspense>
          }
        />
      )}
      {view === 'triple' && (
        <MultiViewportTriple
          plan={<CanvasFrame>{(w, h) => <FloorPlan width={w} height={h} />}</CanvasFrame>}
          three={
            <Suspense fallback={<LoadingState label="Loading 3D…" />}>
              <Preview3D />
            </Suspense>
          }
          elevation={
            <Suspense fallback={<LoadingState label="Loading elevation…" />}>
              <ElevationView syncWallSelection />
            </Suspense>
          }
        />
      )}
      {view === 'elevation' && (
        <Pane dark>
          <Suspense fallback={<LoadingState label="Loading elevation…" />}>
            <ElevationView />
          </Suspense>
        </Pane>
      )}
      {view === 'section' && (
        <Pane dark>
          <Suspense fallback={<LoadingState label="Loading section…" />}>
            <SectionView />
          </Suspense>
        </Pane>
      )}
      {view === 'walkthrough' && (
        <Pane dark>
          <Suspense fallback={<LoadingState label="Loading walk-through…" />}>
            <Preview3D />
          </Suspense>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 text-[11px] text-white bg-black/60 border border-white/20 px-3 py-1.5 rounded-md backdrop-blur-sm">
            Click canvas to capture · WASD to walk · Shift to run · Esc to release
          </div>
          <DaylightHUD includeLightsToggle />
          <XrLaunchButton />
        </Pane>
      )}
      {view === 'quad' && (
        <QuadPanes
          plan={<CanvasFrame>{(w, h) => <FloorPlan width={w} height={h} />}</CanvasFrame>}
          three={
            <Suspense fallback={<LoadingState label="Loading 3D…" />}>
              <Preview3D />
            </Suspense>
          }
          front={
            <Suspense fallback={<LoadingState label="Loading…" />}>
              <ElevationView label="Front" />
            </Suspense>
          }
          side={
            <Suspense fallback={<LoadingState label="Loading…" />}>
              <ElevationView label="Side" />
            </Suspense>
          }
        />
      )}
      {floatingMeasurements && <MeasurementHUD />}
    </div>
  );
}

/**
 * Day/night slider + lights toggle, anchored bottom-left of the 3D pane.
 * Driven by `useWorkspaceStore.daylightHour` (0-24) and `lightsOn`. The
 * `Preview3D` scene reads these and recomputes sun direction, ambient tint,
 * environment preset, and interior fixture brightness in real time.
 */
function DaylightHUD({ includeLightsToggle = false }: { includeLightsToggle?: boolean }) {
  const hour = useWorkspaceStore((s) => s.daylightHour);
  const setHour = useWorkspaceStore((s) => s.setDaylightHour);
  const lightsOn = useWorkspaceStore((s) => s.lightsOn);
  const toggleLights = useWorkspaceStore((s) => s.toggleLights);
  const qualityFx = useWorkspaceStore((s) => s.qualityFx);
  const setQualityFx = useWorkspaceStore((s) => s.setQualityFx);
  const explodedFactor = useWorkspaceStore((s) => s.explodedFactor);
  const setExplodedFactor = useWorkspaceStore((s) => s.setExplodedFactor);
  const label = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;
  const emoji = hour < 5 || hour > 21 ? '🌙' : hour < 7 ? '🌅' : hour < 18 ? '☀️' : hour < 19 ? '🌇' : '🌆';
  return (
    <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-md bg-black/60 backdrop-blur-sm border border-white/10 px-3 py-1.5 text-[11px] text-white">
      <span className="text-base leading-none">{emoji}</span>
      <input
        type="range"
        min={0}
        max={24}
        step={0.25}
        value={hour}
        onChange={(e) => setHour(Number(e.target.value))}
        className="w-32 accent-amber-400"
        title="Time of day"
      />
      <span className="font-mono w-10 text-right tabular-nums">{label}</span>
      {includeLightsToggle && (
        <button
          type="button"
          onClick={toggleLights}
          className={`ml-1 px-2 py-0.5 rounded uppercase tracking-wider text-[10px] ${
            lightsOn ? 'bg-amber-500 text-black' : 'bg-white/10 text-white/70 hover:bg-white/20'
          }`}
          title="Toggle interior fixtures (walkthrough only)"
        >
          Lights
        </button>
      )}
      <span className="ml-1 inline-flex items-center gap-1 border-l border-white/10 pl-2" title="Exploded assembly view (modules split into panels)">
        <span className="text-[10px] uppercase tracking-wider text-white/60">Explode</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={explodedFactor}
          onChange={(e) => setExplodedFactor(Number(e.target.value))}
          className="w-20 accent-sky-400"
        />
      </span>
      <span className="ml-1 inline-flex rounded overflow-hidden border border-white/10" title="Render quality (AO, bloom, contact shadows)">
        {(['low', 'med', 'high'] as const).map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => setQualityFx(q)}
            className={`px-1.5 py-0.5 uppercase tracking-wider text-[10px] ${
              qualityFx === q ? 'bg-white/20 text-white' : 'bg-transparent text-white/60 hover:bg-white/10'
            }`}
          >
            {q}
          </button>
        ))}
      </span>
    </div>
  );
}

/**
 * Floating "Enter VR / AR" button. Shown only when the browser exposes
 * `navigator.xr` and the corresponding session mode is supported. Uses the
 * shared XR store from `Preview3D.tsx` so the same Canvas hosts the session.
 */
function XrLaunchButton() {
  const [vr, setVr] = useState(false);
  const [ar, setAr] = useState(false);
  const bakeView = useWorkspaceStore((s) => s.bakeView);
  const toggleBakeView = useWorkspaceStore((s) => s.toggleBakeView);
  useLayoutEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean> } }).xr;
    if (!xr?.isSessionSupported) return;
    let alive = true;
    xr.isSessionSupported('immersive-vr').then((ok) => alive && setVr(!!ok)).catch(() => undefined);
    xr.isSessionSupported('immersive-ar').then((ok) => alive && setAr(!!ok)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!vr && !ar) {
    // Even without WebXR, expose the Quest bake-view toggle: it's useful
    // for low-spec laptops too and lets designers preview what their
    // Quest viewers will actually see.
    return (
      <div className="absolute top-3 right-3 z-10 flex gap-2">
        <button
          type="button"
          onClick={toggleBakeView}
          className={`text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-md shadow-lg ${
            bakeView ? 'bg-amber-500 text-black' : 'bg-slate-700 text-white hover:bg-slate-600'
          }`}
          title="Quest bake-view: forces low-quality preset for standalone HMDs"
        >
          {bakeView ? 'Bake on' : 'Bake-view'}
        </button>
      </div>
    );
  }
  return (
    <div className="absolute top-3 right-3 z-10 flex gap-2">
      <button
        type="button"
        onClick={toggleBakeView}
        className={`text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-md shadow-lg ${
          bakeView ? 'bg-amber-500 text-black' : 'bg-slate-700 text-white hover:bg-slate-600'
        }`}
        title="Quest bake-view: forces low-quality preset for standalone HMDs"
      >
        {bakeView ? 'Bake on' : 'Bake-view'}
      </button>
      {vr && (
        <button
          type="button"
          onClick={() => import('../preview3d/Preview3D').then((m) => m.enterVR())}
          className="text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-500 shadow-lg"
          title="Enter immersive VR session"
        >
          Enter VR
        </button>
      )}
      {ar && (
        <button
          type="button"
          onClick={() => import('../preview3d/Preview3D').then((m) => m.enterAR())}
          className="text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-md bg-sky-600 text-white hover:bg-sky-500 shadow-lg"
          title="Enter immersive AR session"
        >
          Enter AR
        </button>
      )}
    </div>
  );
}

function Pane({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <div
      className="h-full w-full min-h-0 min-w-0"
      data-canvas-theme={dark ? 'dark' : undefined}
      style={dark ? { background: 'var(--ws-canvas-3d)' } : undefined}
    >
      {children}
    </div>
  );
}

function QuadPanes({
  plan,
  three,
  front,
  side,
}: {
  plan: ReactNode;
  three: ReactNode;
  front: ReactNode;
  side: ReactNode;
}) {
  return (
    <div className="grid h-full w-full gap-px bg-[color:var(--border)]" style={{ gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }}>
      <Pane>
        <PaneLabel>Plan</PaneLabel>
        {plan}
      </Pane>
      <div className="relative" style={{ background: 'var(--ws-canvas-3d)' }} data-canvas-theme="dark">
        <PaneLabel>3D</PaneLabel>
        {three}
      </div>
      <Pane>
        <PaneLabel>Front</PaneLabel>
        {front}
      </Pane>
      <Pane>
        <PaneLabel>Side</PaneLabel>
        {side}
      </Pane>
    </div>
  );
}

function PaneLabel({ children }: { children: ReactNode }) {
  return (
    <div className="absolute top-2 left-2 z-10 text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] bg-[color:var(--ws-overlay)] border border-[color:var(--ws-overlay-border)] px-1.5 py-0.5 rounded">
      {children}
    </div>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="h-full w-full flex items-center justify-center text-[color:var(--muted-foreground)] text-sm">
      {label}
    </div>
  );
}

function CanvasFrame({ children }: { children: (w: number, h: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setSize({ w: Math.floor(r.width), h: Math.floor(r.height) });
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="absolute inset-0">
      {size.w > 0 && size.h > 0 ? children(size.w, size.h) : null}
    </div>
  );
}
