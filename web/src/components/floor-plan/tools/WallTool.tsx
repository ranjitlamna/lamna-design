import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance, angleDeg } from './geometry';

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
      state.start = world;
      state.cursor = world;
      emit();
      return;
    }
    if (distance(state.start, world) < 50) {
      // Too close - treat as cancel.
      state.start = null;
      emit();
      return;
    }
    ds.addWall(ctx.roomId, {
      id: newId('wall'),
      start: state.start,
      end: world,
      height: 2700,
      thickness: 150,
    });
    // Continue chaining
    state.start = world;
    emit();
  },
  onPointerMove: (world, ctx) => {
    state.cursor = world;
    if (state.start) {
      const len = distance(state.start, world);
      const ang = angleDeg(state.start, world);
      ctx.setHud({ length: len, angle: ang, snap: 'wall' });
    } else {
      ctx.setHud({ length: null, angle: null, snap: null });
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
