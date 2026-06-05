import type { ReactNode } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { useWorkspaceStore } from '../../stores/workspace.store';

/**
 * WS-P2-15 — resizable plan / 3D split (`react-resizable-panels` v4 `Group` API).
 * Sizes persist via `viewportSplitPct` in the workspace store.
 */
export function MultiViewportSplit({ left, right }: { left: ReactNode; right: ReactNode }) {
  const pct = useWorkspaceStore((s) => s.viewportSplitPct);
  const setPct = useWorkspaceStore((s) => s.setViewportSplitPct);
  const rest = Math.max(15, Math.min(85, 100 - pct));
  return (
    <Group
      orientation="horizontal"
      className="h-full w-full"
      defaultLayout={{ plan: pct, three: rest }}
      onLayoutChanged={(layout) => {
        const p = layout.plan;
        if (typeof p === 'number') setPct(p);
      }}
    >
      <Panel id="plan" defaultSize={pct} minSize={15} className="min-h-0 min-w-0">
        <div className="relative h-full w-full min-h-0 min-w-0">{left}</div>
      </Panel>
      <Separator className="w-px shrink-0 bg-[color:var(--border)] hover:bg-sky-500/60" />
      <Panel id="three" defaultSize={rest} minSize={15} className="min-h-0 min-w-0">
        <div
          className="relative h-full w-full min-h-0 min-w-0"
          data-canvas-theme="dark"
          style={{ background: 'var(--ws-canvas-3d)' }}
        >
          {right}
        </div>
      </Panel>
    </Group>
  );
}

/** BI-D2 — plan + 3D + elevation; sizes persist in `viewportTriplePct`. */
export function MultiViewportTriple({
  plan,
  three,
  elevation,
}: {
  plan: ReactNode;
  three: ReactNode;
  elevation: ReactNode;
}) {
  const triple = useWorkspaceStore((s) => s.viewportTriplePct);
  const setTriple = useWorkspaceStore((s) => s.setViewportTriplePct);
  const { plan: p0, three: t0, elevation: e0 } = triple;
  return (
    <Group
      orientation="horizontal"
      className="h-full w-full"
      defaultLayout={{ plan: p0, three: t0, elevation: e0 }}
      onLayoutChanged={(layout) => {
        const p = layout.plan;
        const t = layout.three;
        const e = layout.elevation;
        if (typeof p === 'number' && typeof t === 'number' && typeof e === 'number') {
          setTriple({ plan: p, three: t, elevation: e });
        }
      }}
    >
      <Panel id="plan" defaultSize={p0} minSize={15} className="min-h-0 min-w-0">
        <div className="relative h-full w-full min-h-0 min-w-0">
          <div className="absolute top-2 left-2 z-10 text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] bg-[color:var(--ws-overlay)] border border-[color:var(--ws-overlay-border)] px-1.5 py-0.5 rounded">
            Plan
          </div>
          {plan}
        </div>
      </Panel>
      <Separator className="w-px shrink-0 bg-[color:var(--border)] hover:bg-sky-500/60" />
      <Panel id="three" defaultSize={t0} minSize={15} className="min-h-0 min-w-0">
        <div
          className="relative h-full w-full min-h-0 min-w-0"
          data-canvas-theme="dark"
          style={{ background: 'var(--ws-canvas-3d)' }}
        >
          <div className="absolute top-2 left-2 z-10 text-[10px] uppercase tracking-wider text-white/70 bg-black/50 border border-white/15 px-1.5 py-0.5 rounded">
            3D
          </div>
          {three}
        </div>
      </Panel>
      <Separator className="w-px shrink-0 bg-[color:var(--border)] hover:bg-sky-500/60" />
      <Panel id="elevation" defaultSize={e0} minSize={15} className="min-h-0 min-w-0">
        <div className="relative h-full w-full min-h-0 min-w-0" data-canvas-theme="dark">
          {elevation}
        </div>
      </Panel>
    </Group>
  );
}
