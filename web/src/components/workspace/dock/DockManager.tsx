import { useMemo, type ReactNode } from 'react';
import { Group, Panel, Separator, type Layout } from 'react-resizable-panels';
import { useWorkspace, useWorkspaceStore, type DockZone, type PanelId } from '../../../stores/workspace.store';
import { panelRegistry } from './PanelRegistry';
import { PanelHost } from './PanelHost';

interface DockManagerProps {
  /** What to render in the central canvas region. */
  center: ReactNode;
  /** Optional fixed-width chrome rendered to the left of the resizable left
   *  zone (e.g. the ToolRail). */
  leftRail?: ReactNode;
  /** Optional fixed-width chrome rendered to the right of the resizable
   *  right zone (mirror of {@link leftRail}, e.g. the PanelRail). */
  rightRail?: ReactNode;
  /** Optional fixed chrome rendered above the panel group (TopRibbon). */
  topBar?: ReactNode;
  /** Optional chrome rendered below the panel group (status bar). */
  bottomBar?: ReactNode;
}

/**
 * The top-level dockable shell. Reads the current layout from the workspace
 * store and renders left / center / right / bottom zones using
 * react-resizable-panels v4 (`Group` + `Panel` + `Separator`). Panels assigned
 * to "floating" are positioned absolutely on top of the center.
 */
export function DockManager({ center, leftRail, rightRail, topBar, bottomBar }: DockManagerProps) {
  const sizes = useWorkspace((s) => s.layout.sizes);
  const setSizes = useWorkspaceStore((s) => s.setSizes);

  const grouped = useGroupedSlots();

  const showLeft = grouped.left.length > 0;
  const showRight = grouped.right.length > 0;
  const showBottom = grouped.bottom.length > 0;

  const horizontalLayout: Layout = useMemo(() => {
    const left = sizes.left || 18;
    const right = sizes.right || 22;
    const center = Math.max(20, 100 - (showLeft ? left : 0) - (showRight ? right : 0));
    const out: Layout = { 'zone-center': center };
    if (showLeft) out['zone-left'] = left;
    if (showRight) out['zone-right'] = right;
    return out;
  }, [sizes.left, sizes.right, showLeft, showRight]);

  const verticalLayout: Layout = useMemo(() => {
    const bottom = sizes.bottom || 22;
    const canvas = Math.max(20, 100 - (showBottom ? bottom : 0));
    const out: Layout = { 'zone-canvas': canvas };
    if (showBottom) out['zone-bottom'] = bottom;
    return out;
  }, [sizes.bottom, showBottom]);

  return (
    <div className="flex h-screen w-full min-w-0 flex-col overflow-hidden bg-[color:var(--background)] text-[color:var(--foreground)]">
      {topBar}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {leftRail}
        <PanelGroupWrapper rightRail={rightRail}>
        <Group
          orientation="horizontal"
          className="flex-1 min-w-0"
          defaultLayout={horizontalLayout}
          onLayoutChanged={(l) => {
            const next: { left?: number; right?: number } = {};
            if (showLeft && typeof l['zone-left'] === 'number') next.left = l['zone-left'];
            if (showRight && typeof l['zone-right'] === 'number') next.right = l['zone-right'];
            if (next.left !== undefined || next.right !== undefined) setSizes(next);
          }}
        >
          {showLeft && (
            <>
              <Panel
                id="zone-left"
                minSize={10}
                defaultSize={sizes.left || 18}
                className="flex flex-col gap-1 p-1.5 min-w-0"
              >
                <ZoneStack panels={grouped.left} />
              </Panel>
              <Separator className="ws-resize-handle" />
            </>
          )}

          <Panel id="zone-center" minSize={30} className="min-w-0 min-h-0">
            <Group
              orientation="vertical"
              className="h-full w-full"
              defaultLayout={verticalLayout}
              onLayoutChanged={(l) => {
                if (showBottom && typeof l['zone-bottom'] === 'number') {
                  setSizes({ bottom: l['zone-bottom'] });
                }
              }}
            >
              <Panel
                id="zone-canvas"
                minSize={30}
                defaultSize={showBottom ? 100 - (sizes.bottom || 22) : 100}
                className="relative min-h-0"
              >
                {center}
                <FloatingZone panels={grouped.floating} />
              </Panel>
              {showBottom && (
                <>
                  <Separator className="ws-resize-handle" />
                  <Panel
                    id="zone-bottom"
                    minSize={10}
                    defaultSize={sizes.bottom || 22}
                    className="flex flex-col gap-1 p-1.5 min-h-0"
                  >
                    <ZoneStack panels={grouped.bottom} horizontal />
                  </Panel>
                </>
              )}
            </Group>
          </Panel>

          {showRight && (
            <>
              <Separator className="ws-resize-handle" />
              <Panel
                id="zone-right"
                minSize={12}
                defaultSize={sizes.right || 22}
                className="flex flex-col gap-1 p-1.5 min-w-0"
              >
                <ZoneStack panels={grouped.right} />
              </Panel>
            </>
          )}
        </Group>
        </PanelGroupWrapper>
        {rightRail}
      </div>
      {bottomBar}
    </div>
  );
}

/** Just a flex wrapper so the resizable Group + the right rail sit together
 *  inside the row without leaking layout flags into Group's API. The fragment
 *  in the parent JSX keeps Group + rail siblings inside this flex column. */
function PanelGroupWrapper({ children, rightRail }: { children: ReactNode; rightRail?: ReactNode }) {
  void rightRail;
  return <div className="flex-1 flex min-w-0">{children}</div>;
}

interface GroupedSlots {
  left: PanelId[];
  right: PanelId[];
  bottom: PanelId[];
  floating: PanelId[];
}

function useGroupedSlots(): GroupedSlots {
  const slots = useWorkspace((s) => s.layout.slots);
  return useMemo(() => {
    const groups: GroupedSlots = { left: [], right: [], bottom: [], floating: [] };
    const entries = Object.entries(slots) as [PanelId, (typeof slots)[PanelId]][];
    for (const [id, slot] of entries) {
      if (id === 'tool-rail') continue;
      if (!slot.visible) continue;
      if (!panelRegistry.get(id)) continue;
      groups[slot.zone].push(id);
    }
    (Object.keys(groups) as DockZone[]).forEach((zone) => {
      groups[zone].sort((a, b) => slots[a].order - slots[b].order);
    });
    return groups;
  }, [slots]);
}

function ZoneStack({ panels, horizontal = false }: { panels: PanelId[]; horizontal?: boolean }) {
  if (panels.length === 0) return null;
  if (panels.length === 1) {
    return <PanelHost panelId={panels[0]} />;
  }
  return (
    <Group
      orientation={horizontal ? 'horizontal' : 'vertical'}
      className="flex-1 min-h-0 min-w-0 h-full w-full"
    >
      {panels.flatMap((id, idx) =>
        idx === panels.length - 1
          ? [
              <Panel key={id} id={`p-${id}`} minSize={10} className="min-h-0 min-w-0">
                <PanelHost panelId={id} />
              </Panel>,
            ]
          : [
              <Panel key={id} id={`p-${id}`} minSize={10} className="min-h-0 min-w-0">
                <PanelHost panelId={id} />
              </Panel>,
              <Separator key={`sep-${id}`} className="ws-resize-handle" />,
            ]
      )}
    </Group>
  );
}

function FloatingZone({ panels }: { panels: PanelId[] }) {
  if (panels.length === 0) return null;
  return (
    <>
      {panels.map((id, idx) => (
        <FloatingPanel key={id} id={id} idx={idx} />
      ))}
    </>
  );
}

function FloatingPanel({ id, idx }: { id: PanelId; idx: number }) {
  const slot = useWorkspace((s) => s.layout.slots[id]);
  const right = 16 + idx * 24;
  const bottom = 16 + idx * 24;
  return (
    <div
      className="ws-floating"
      style={{
        right: slot.floatX === undefined ? right : undefined,
        bottom: slot.floatY === undefined ? bottom : undefined,
        left: slot.floatX,
        top: slot.floatY,
        width: slot.floatW ?? 220,
        height: slot.floatH ?? 180,
      }}
    >
      <PanelHost panelId={id} />
    </div>
  );
}
