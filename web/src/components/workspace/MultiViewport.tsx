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
