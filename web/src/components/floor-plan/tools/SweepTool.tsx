import { useEffect, useState } from 'react';
import { Circle, Line } from 'react-konva';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import type { ToolHandler, WorldPoint } from './types';
import { distance } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';
import { appendSweepDraftPoint, commitSweepDraft, commitLatheSweep, clearSweepDraft } from '../../../lib/sweepDraft';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let latheCenter: WorldPoint | null = null;

/**
 * Follow Me / lathe tool (plan). 3D edge picking handled by Sweep3DLayer.
 */
export const sweepTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const sweepMode = useWorkspaceStore.getState().sweepMode;

    if (sweepMode === 'lathe') {
      if (!latheCenter) {
        const d0 = ctx.snapDetail(world);
        latheCenter = d0.point;
        appendSweepDraftPoint({ x: d0.point.x, y: d0.point.y, elevation: 0 });
        const h0 = snapHudFromResult(d0);
        ctx.setHud({ length: null, angle: null, snap: 'Lathe center', snapBadge: h0.snapBadge });
        emit();
        return;
      }
      const d = ctx.snapDetail(world, { from: latheCenter });
      commitLatheSweep(ctx.roomId, { x: latheCenter.x, y: latheCenter.y, elevation: 0 }, { x: d.point.x, y: d.point.y, elevation: 0 });
      latheCenter = null;
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
      emit();
      return;
    }

    const draft = useWorkspaceStore.getState().sweepDraftPoints;
    const first = draft[0];
    if (first && draft.length >= 2 && distance({ x: first.x, y: first.y }, world) < 50) {
      commitSweepDraft(ctx.roomId);
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
      emit();
      return;
    }
    const last = draft[draft.length - 1];
    if (last && distance({ x: last.x, y: last.y }, world) < 50) return;

    const d = ctx.snapDetail(world, last ? { from: { x: last.x, y: last.y } } : undefined);
    appendSweepDraftPoint({ x: d.point.x, y: d.point.y, elevation: 0 });
    const hud = snapHudFromResult(d);
    ctx.setHud({
      length: last ? distance({ x: last.x, y: last.y }, d.point) : null,
      angle: null,
      snap: `${draft.length + 1} pts — click start to close`,
      snapBadge: hud.snapBadge,
    });
    emit();
  },
  onPointerMove: (world, ctx) => {
    const sweepMode = useWorkspaceStore.getState().sweepMode;
    const draft = useWorkspaceStore.getState().sweepDraftPoints;
    if (sweepMode === 'lathe') {
      if (latheCenter) {
        const d = ctx.snapDetail(world, { from: latheCenter });
        useWorkspaceStore.getState().setSweepDraftCursor({ x: d.point.x, y: d.point.y, elevation: 0 });
        ctx.setHud({
          length: distance(latheCenter, d.point),
          angle: null,
          snap: 'Lathe radius',
          snapBadge: snapHudFromResult(d).snapBadge,
        });
      } else {
        const d = ctx.snapDetail(world);
        useWorkspaceStore.getState().setSweepDraftCursor({ x: d.point.x, y: d.point.y, elevation: 0 });
        ctx.setHud({ length: null, angle: null, snap: 'Lathe center', snapBadge: snapHudFromResult(d).snapBadge });
      }
      emit();
      return;
    }
    const last = draft[draft.length - 1];
    const d = ctx.snapDetail(world, last ? { from: { x: last.x, y: last.y } } : undefined);
    useWorkspaceStore.getState().setSweepDraftCursor({ x: d.point.x, y: d.point.y, elevation: 0 });
    ctx.setHud({
      length: last ? distance({ x: last.x, y: last.y }, d.point) : null,
      angle: null,
      snap: `${draft.length} pts`,
      snapBadge: snapHudFromResult(d).snapBadge,
    });
    emit();
  },
  renderOverlay: () => <SweepOverlay />,
};

export function resetSweepTool() {
  latheCenter = null;
  clearSweepDraft();
  emit();
}

function SweepOverlay() {
  const [, force] = useState(0);
  const sweepMode = useWorkspaceStore((s) => s.sweepMode);
  const draft = useWorkspaceStore((s) => s.sweepDraftPoints);
  const cursor = useWorkspaceStore((s) => s.sweepDraftCursor);
  useEffect(() => {
    const fn = () => force((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  if (sweepMode === 'lathe') {
    const center = draft[0];
    if (!center && !cursor) return null;
    return (
      <>
        {center ? <Circle x={center.x} y={center.y} radius={28} fill="#0ea5e9" listening={false} /> : null}
        {center && cursor ? (
          <>
            <Line
              points={[center.x, center.y, cursor.x, cursor.y]}
              stroke="#0ea5e9"
              strokeWidth={40}
              listening={false}
              dash={[80, 60]}
              opacity={0.7}
            />
            <Circle
              x={cursor.x}
              y={cursor.y}
              radius={distance({ x: center.x, y: center.y }, { x: cursor.x, y: cursor.y })}
              stroke="#0ea5e9"
              strokeWidth={30}
              listening={false}
              dash={[120, 80]}
              opacity={0.5}
            />
          </>
        ) : null}
      </>
    );
  }

  if (draft.length === 0 && !cursor) return null;
  const pts = [...draft.flatMap((p) => [p.x, p.y]), ...(cursor ? [cursor.x, cursor.y] : [])];
  return (
    <>
      {pts.length >= 4 ? (
        <Line points={pts} stroke="#0ea5e9" strokeWidth={40} listening={false} dash={[80, 60]} opacity={0.7} />
      ) : null}
      {draft.map((p, i) => (
        <Circle key={i} x={p.x} y={p.y} radius={24} fill="#0ea5e9" listening={false} />
      ))}
    </>
  );
}
