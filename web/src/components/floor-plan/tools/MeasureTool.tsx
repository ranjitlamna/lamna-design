import { useEffect, useState } from 'react';
import { Line, Circle, Text } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance, angleDeg } from './geometry';

let start: WorldPoint | null = null;
let cursor: WorldPoint | null = null;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

/**
 * Two-click linear measurement. The first click sets the anchor; the second
 * commits a Dimension to the current room.
 */
export const measureTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (start === null) {
      start = world;
      cursor = world;
      emit();
      return;
    }
    if (distance(start, world) < 50) {
      start = null;
      emit();
      return;
    }
    ds.addDimension(ctx.roomId, {
      id: newId('dim'),
      start: { ...start },
      end: { ...world },
      offset: 200,
    });
    start = null;
    cursor = null;
    ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
    emit();
  },
  onPointerMove: (world, ctx) => {
    cursor = world;
    if (start) {
      ctx.setHud({ length: distance(start, world), angle: angleDeg(start, world), snap: null, snapBadge: null });
    }
    emit();
  },
  renderOverlay: () => <MeasureOverlay />,
};

export function resetMeasureTool() {
  start = null;
  cursor = null;
  emit();
}

function MeasureOverlay() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!start || !cursor) return null;
  const len = distance(start, cursor);
  return (
    <>
      <Line
        points={[start.x, start.y, cursor.x, cursor.y]}
        stroke="#f59e0b"
        strokeWidth={6}
        listening={false}
        dash={[24, 18]}
      />
      <Circle x={start.x} y={start.y} radius={28} fill="#f59e0b" listening={false} />
      <Circle x={cursor.x} y={cursor.y} radius={20} stroke="#f59e0b" strokeWidth={6} listening={false} />
      <Text
        x={(start.x + cursor.x) / 2}
        y={(start.y + cursor.y) / 2 - 80}
        text={`${Math.round(len)} mm`}
        fontSize={140}
        fill="#f59e0b"
        listening={false}
      />
    </>
  );
}
