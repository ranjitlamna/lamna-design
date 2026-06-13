import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import type { ToolHandler, WorldPoint } from './types';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';

let polyline: WorldPoint[] = [];
let cursor: WorldPoint | null = null;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

/**
 * Free-form polyline. Each click adds a vertex; double-click commits each
 * segment as a series of zero-thickness "sketch" walls (purely visual,
 * not part of the room boundary). Esc clears.
 *
 * For v1 we just use thin walls so users can sketch over a tracing layer
 * before promoting them to real walls.
 */
export const sketcherTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (polyline.length >= 1 && Math.hypot(world.x - polyline[polyline.length - 1].x, world.y - polyline[polyline.length - 1].y) < 50) {
      // Commit all segments as sketch walls
      for (let i = 1; i < polyline.length; i++) {
        ds.addWall(ctx.roomId, {
          id: newId('sketch'),
          start: polyline[i - 1],
          end: polyline[i],
          height: 100,
          thickness: 30,
        });
      }
      polyline = [];
      cursor = null;
      emit();
      return;
    }
    polyline.push(world);
    emit();
  },
  onPointerMove: (world, ctx) => {
    cursor = world;
    ctx.setHud({ length: null, angle: null, snap: `${polyline.length} pts` });
    emit();
  },
  renderOverlay: () => <SketcherOverlay />,
};

export function resetSketcherTool() {
  polyline = [];
  cursor = null;
  emit();
}

/** In-progress sketcher polyline (plan mm coords) for AI sketch→walls assist. */
export function getSketcherPolyline(): WorldPoint[] {
  return [...polyline];
}

function SketcherOverlay() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (polyline.length === 0) return null;
  const points: number[] = [];
  polyline.forEach((p) => points.push(p.x, p.y));
  if (cursor) points.push(cursor.x, cursor.y);
  return (
    <>
      <Line points={points} stroke="#ec4899" strokeWidth={5} listening={false} dash={[16, 14]} />
      {polyline.map((p, i) => (
        <Circle key={i} x={p.x} y={p.y} radius={18} fill="#ec4899" listening={false} />
      ))}
    </>
  );
}
