import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance, angleDeg } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';

interface WallToolState {
  start: WorldPoint | null;
  cursor: WorldPoint | null;
}

const state: WallToolState = { start: null, cursor: null };
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

/**
 * Two-click wall placement. First click sets the start, the second click
 * commits a wall to the active room and starts a new wall from the
 * end-point (sketch-style chained drawing). ESC cancels.
 */
export const wallTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (state.start === null) {
      const d0 = ctx.snapDetail(world);
      state.start = d0.point;
      state.cursor = d0.point;
      const h0 = snapHudFromResult(d0);
      ctx.setHud({ length: null, angle: null, snap: h0.snap, snapBadge: h0.snapBadge });
      emit();
      return;
    }
    const d = ctx.snapDetail(world, { from: state.start });
    if (distance(state.start, d.point) < 50) {
      // Too close - treat as cancel.
      state.start = null;
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
      emit();
      return;
    }
    ds.addWall(ctx.roomId, {
      id: newId('wall'),
      start: state.start,
      end: d.point,
      height: 2700,
      thickness: 150,
    });
    // Continue chaining
    state.start = d.point;
    state.cursor = d.point;
    emit();
  },
  onPointerMove: (world, ctx) => {
    if (state.start) {
      const d = ctx.snapDetail(world, { from: state.start });
      state.cursor = d.point;
      const len = distance(state.start, d.point);
      const ang = angleDeg(state.start, d.point);
      const hud = snapHudFromResult(d);
      ctx.setHud({ length: len, angle: ang, snap: hud.snap, snapBadge: hud.snapBadge });
    } else {
      const d = ctx.snapDetail(world);
      state.cursor = world;
      const hud = snapHudFromResult(d);
      ctx.setHud({ length: null, angle: null, snap: hud.snap, snapBadge: hud.snapBadge });
    }
    emit();
  },
  renderOverlay: () => <WallToolOverlay />,
};

export function resetWallTool() {
  state.start = null;
  state.cursor = null;
  emit();
}

function WallToolOverlay() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!state.start || !state.cursor) return null;
  return (
    <>
      <Line
        points={[state.start.x, state.start.y, state.cursor.x, state.cursor.y]}
        stroke="#10b981"
        strokeWidth={20}
        opacity={0.55}
        listening={false}
        lineCap="round"
        dash={[40, 20]}
      />
      <Circle x={state.start.x} y={state.start.y} radius={30} fill="#10b981" listening={false} />
      <Circle x={state.cursor.x} y={state.cursor.y} radius={20} stroke="#10b981" strokeWidth={6} listening={false} />
    </>
  );
}
