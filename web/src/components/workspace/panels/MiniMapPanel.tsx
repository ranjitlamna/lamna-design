import { useDesignStore, moduleSignature } from '../../../stores/design.store';
import { useWorkspace } from '../../../stores/workspace.store';
import { useMemo } from 'react';

/** Module to emphasise on the minimap: explicit selection or host of a picked wardrobe insert. */
function highlightedModuleId(
  roomId: string | null,
  selectedModuleId: string | null,
  selection: { kind: string; id: string; parentId?: string }
): string | null {
  if (!roomId) return selectedModuleId;
  if (selection.kind === 'wardrobe-internal' && selection.parentId === roomId) {
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
    const wi = room?.wardrobeInternals?.find((w) => w.id === selection.id);
    if (wi) return wi.moduleId;
  }
  return selectedModuleId;
}

/**
 * Light-weight bird's-eye view of the currently selected room. Future
 * versions will let the user click to recenter the floor-plan camera.
 */
export function MiniMapPanel() {
  const sig = useDesignStore((s) => moduleSignature(s.state));
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const wsSelection = useWorkspace((s) => s.selection);
  const planViewport = useWorkspace((s) => s.planViewport);

  const emphasisModuleId = useMemo(
    () => highlightedModuleId(selectedRoomId, selectedModuleId, wsSelection),
    [selectedRoomId, selectedModuleId, wsSelection]
  );

  const view = useMemo(() => {
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
    if (!room) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    room.walls.forEach((w) => {
      [w.start, w.end].forEach((p) => {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      });
    });
    if (!Number.isFinite(minX)) return null;
    const w = maxX - minX || 1;
    const h = maxY - minY || 1;
    return {
      walls: room.walls.map((wall) => ({
        x1: wall.start.x - minX,
        y1: wall.start.y - minY,
        x2: wall.end.x - minX,
        y2: wall.end.y - minY,
      })),
      modules: room.modules.map((m) => ({
        id: m.id,
        x: m.x - minX,
        y: m.y - minY,
        w: m.width,
        h: m.depth,
      })),
      w,
      h,
      origin: { x: minX, y: minY },
    };
    // Re-derive when the design topology changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, selectedRoomId]);

  if (!view) {
    return (
      <div className="p-3 text-[10px] text-[color:var(--muted-foreground)] text-center">
        No room selected.
      </div>
    );
  }
  const pad = 8;

  return (
    <div className="p-2">
      <svg
        viewBox={`${-pad} ${-pad} ${view.w + pad * 2} ${view.h + pad * 2}`}
        className="w-full h-32"
        preserveAspectRatio="xMidYMid meet"
      >
        {view.walls.map((w, i) => (
          <line
            key={i}
            x1={w.x1}
            y1={w.y1}
            x2={w.x2}
            y2={w.y2}
            stroke="var(--foreground)"
            strokeWidth={Math.max(view.w, view.h) * 0.01}
          />
        ))}
        {view.modules.map((m) => {
          const active = emphasisModuleId !== null && m.id === emphasisModuleId;
          const sw = Math.max(view.w, view.h) * 0.006;
          return (
            <rect
              key={m.id}
              x={m.x}
              y={m.y}
              width={m.w}
              height={m.h}
              fill="var(--primary)"
              opacity={active ? 0.72 : 0.45}
              stroke={active ? '#0ea5e9' : 'none'}
              strokeWidth={active ? sw * 2.5 : 0}
            />
          );
        })}
        {planViewport && planViewport.roomId === selectedRoomId && (() => {
          const vx = planViewport.minX - view.origin.x;
          const vy = planViewport.minY - view.origin.y;
          const vw = planViewport.maxX - planViewport.minX;
          const vh = planViewport.maxY - planViewport.minY;
          const sw = Math.max(view.w, view.h) * 0.008;
          return (
            <rect
              x={vx}
              y={vy}
              width={vw}
              height={vh}
              fill="rgba(56,189,248,0.15)"
              stroke="#0284c7"
              strokeWidth={sw}
              strokeDasharray={`${sw * 4} ${sw * 2}`}
              pointerEvents="none"
            />
          );
        })()}
      </svg>
    </div>
  );
}
