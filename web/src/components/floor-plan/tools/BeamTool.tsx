import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance, angleDeg } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';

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
    if (!start) {
      const d0 = ctx.snapDetail(world);
      start = d0.point;
      cursor = d0.point;
      const h0 = snapHudFromResult(d0);
      ctx.setHud({ length: null, angle: null, snap: h0.snap, snapBadge: h0.snapBadge });
      emit();
      return;
    }
    const d = ctx.snapDetail(world, { from: start });
    const p = d.point;
    if (distance(start, p) < 100) {
      // Too short — abort.
      start = null;
      cursor = null;
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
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
    ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
    emit();
  },
  onPointerMove: (world, ctx) => {
    if (start) {
      const d = ctx.snapDetail(world, { from: start });
      cursor = d.point;
      const hud = snapHudFromResult(d);
      ctx.setHud({
        length: distance(start, cursor),
        angle: angleDeg(start, cursor),
        snap: hud.snap,
        snapBadge: hud.snapBadge,
      });
    } else {
      const d = ctx.snapDetail(world);
      cursor = world;
      const hud = snapHudFromResult(d);
      ctx.setHud({ length: null, angle: null, snap: hud.snap, snapBadge: hud.snapBadge });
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
