import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DesignState } from '@lamna/types';
import { FloorPlan } from '../floor-plan/FloorPlan';
import { MeasurementHUD } from '../workspace/overlays/MeasurementHUD';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { DesignPresenceProvider } from '../collab/DesignPresenceContext';
import {
  ShareBrandChip,
  SharePublicFooter,
  shareBrandTokens,
  type PublicOrgBranding,
} from './PublicShareShell';

const Preview3D = lazy(() =>
  import('../preview3d/Preview3D').then((m) => ({ default: m.Preview3D }))
);
const ElevationView = lazy(() =>
  import('../preview3d/ElevationView').then((m) => ({ default: m.ElevationView }))
);

export type PublicViewerTab = 'plan' | 'elevation' | '3d';

export interface PublicDesignViewerProps {
  designId: string;
  token: string;
  name: string;
  state: DesignState;
  revision: number;
  branding?: PublicOrgBranding;
  expiresAt?: string;
}

/** Read-only plan + elevation + 3D viewer for share tokens (Track 7.1). */
export function PublicDesignViewer({
  designId,
  token,
  name,
  state,
  revision,
  branding,
  expiresAt,
}: PublicDesignViewerProps) {
  const hydrate = useDesignStore((s) => s.hydrateFromServer);
  const [tab, setTab] = useState<PublicViewerTab>('plan');
  const tokens = shareBrandTokens(branding);

  useEffect(() => {
    hydrate(state, revision);
  }, [hydrate, state, revision]);

  useEffect(() => {
    const ws = useWorkspaceStore.getState();
    ws.setPublicViewerMode(true);
    ws.setViewMode(tab === '3d' ? '3d' : tab === 'elevation' ? 'elevation' : 'plan');
    ws.setTool(tab === 'plan' ? 'measure' : 'select');
    return () => ws.setPublicViewerMode(false);
  }, [tab]);

  return (
    <DesignPresenceProvider designId={designId} shareToken={token} displayName="Viewer">
      <div className="relative flex h-[100dvh] w-full flex-col bg-[color:var(--background)]">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[color:var(--border)] bg-[color:var(--card)] px-3 py-2">
          <ShareBrandChip branding={branding} title={name} subtitle="Read-only viewer" />
          <div className="ml-auto flex flex-wrap gap-1">
            {(['plan', 'elevation', '3d'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize ${
                  tab === t
                    ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
                    : 'border border-[color:var(--border)] hover:bg-[color:var(--muted)]'
                }`}
              >
                {t === '3d' ? '3D' : t}
              </button>
            ))}
            {tab === 'plan' ? (
              <>
                <button
                  type="button"
                  onClick={() => useWorkspaceStore.getState().setTool('measure')}
                  className="rounded-md border border-[color:var(--border)] px-2.5 py-1 text-[11px] hover:bg-[color:var(--muted)]"
                >
                  Tape measure
                </button>
                <button
                  type="button"
                  onClick={() => useWorkspaceStore.getState().setTool('pan')}
                  className="rounded-md border border-[color:var(--border)] px-2.5 py-1 text-[11px] hover:bg-[color:var(--muted)]"
                >
                  Pan
                </button>
              </>
            ) : null}
          </div>
        </header>
        <main className="relative min-h-0 flex-1">
          {tab === 'plan' ? (
            <div className="relative h-full w-full bg-[color:var(--ws-canvas)]">
              <CanvasFrame>{(w, h) => <FloorPlan width={w} height={h} />}</CanvasFrame>
              <MeasurementHUD />
            </div>
          ) : null}
          {tab === 'elevation' ? (
            <div className="h-full w-full" data-canvas-theme="dark" style={{ background: 'var(--ws-canvas-3d)' }}>
              <Suspense fallback={<Loading label="Loading elevation…" />}>
                <ElevationView />
              </Suspense>
            </div>
          ) : null}
          {tab === '3d' ? (
            <div className="h-full w-full" data-canvas-theme="dark" style={{ background: 'var(--ws-canvas-3d)' }}>
              <Suspense fallback={<Loading label="Loading 3D…" />}>
                <Preview3D />
              </Suspense>
            </div>
          ) : null}
        </main>
        <SharePublicFooter branding={branding} expiresAt={expiresAt} mode="preview" />
        <style>{`:root { --primary: ${tokens.primary}; }`}</style>
      </div>
    </DesignPresenceProvider>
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

function Loading({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center text-sm text-[color:var(--muted-foreground)]">
      {label}
    </div>
  );
}
