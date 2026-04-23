import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance, angleDeg } from './geometry';

let start: WorldPoint | null = null;
let cursor: WorldPoint | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Two-click beam tool. First click anchors the start, second click commits
 * a 230mm-wide × 450mm-deep RC beam at the snapped end point.
 */
export const beamTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const p = ctx.snap(world);
    if (!start) {
      start = p;
      cursor = p;
      emit();
      return;
    }
    if (distance(start, p) < 100) {
      // Too short — abort.
      start = null;
      cursor = null;
      emit();
      return;
    }
    ds.addBeam(ctx.roomId, {
      id: newId('beam'),
      start: { ...start },
      end: { ...p },
      width: 230,
      height: 450,
    });
    start = null;
    cursor = null;
    ctx.setHud({ length: null, angle: null, snap: null });
    emit();
  },
  onPointerMove: (world, ctx) => {
    cursor = ctx.snap(world);
    if (start) {
      ctx.setHud({
        length: distance(start, cursor),
        angle: angleDeg(start, cursor),
        snap: 'beam',
      });
    }
    emit();
  },
  renderOverlay: () => <BeamOverlay />,
};

export function resetBeamTool() {
  start = null;
  cursor = null;
  emit();
}

function BeamOverlay() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!start || !cursor) return null;
  return (
    <>
      <Line
        points={[start.x, start.y, cursor.x, cursor.y]}
        stroke="#9333ea"
        strokeWidth={50}
        listening={false}
        dash={[80, 60]}
        opacity={0.7}
      />
      <Circle x={start.x} y={start.y} radius={28} fill="#9333ea" listening={false} />
    </>
  );
}
