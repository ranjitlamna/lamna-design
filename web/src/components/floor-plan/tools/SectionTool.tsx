import { useEffect, useState } from 'react';
import { Circle, Line } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { angleDeg, distance } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';

/**
 * Two-click section-plane authoring tool. First click anchors the cut-line
 * start, second click commits a `SectionPlane` whose `viewDirection` is set
 * to the side the cursor was on relative to the line at commit time.
 *
 * Live overlay shows the in-flight cut + the current view direction (small
 * arrow off the midpoint, snapping to the cursor's side of the line).
 */
let start: WorldPoint | null = null;
let cursor: WorldPoint | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const sectionTool: ToolHandler = {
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
      // Too short to be a meaningful cut — abort.
      start = null;
      cursor = null;
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
      emit();
      return;
    }
    // Default the camera to the right-hand side of the directed line; users
    // can flip it from the Structure panel or by dragging the section
    // plane's endpoint handles.
    const n = (ds.state.rooms.find((r) => r.id === ctx.roomId)?.sectionPlanes?.length ?? 0) + 1;
    const label = `Section ${n}`;
    ds.addSectionPlane(ctx.roomId, {
      id: newId('sec'),
      start: { ...start },
      end: { ...p },
      viewDirection: 'right',
      name: label,
      label,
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
  renderOverlay: () => <SectionOverlay />,
};

export function resetSectionTool() {
  start = null;
  cursor = null;
  emit();
}

function SectionOverlay() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!start || !cursor) return null;
  // View-direction arrow drawn off the right-hand side of the directed line.
  const dx = cursor.x - start.x;
  const dy = cursor.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dy / len;
  const ny = -dx / len;
  const midX = (start.x + cursor.x) / 2;
  const midY = (start.y + cursor.y) / 2;
  const arrowEnd = { x: midX + nx * 600, y: midY + ny * 600 };
  return (
    <>
      <Line
        points={[start.x, start.y, cursor.x, cursor.y]}
        stroke="#0891b2"
        strokeWidth={18}
        dash={[120, 60, 30, 60]}
        listening={false}
      />
      <Circle x={start.x} y={start.y} radius={50} fill="#0891b2" listening={false} />
      <Circle x={cursor.x} y={cursor.y} radius={50} fill="#0891b2" listening={false} />
      <Line
        points={[midX, midY, arrowEnd.x, arrowEnd.y]}
        stroke="#0891b2"
        strokeWidth={12}
        listening={false}
      />
      <Circle x={arrowEnd.x} y={arrowEnd.y} radius={40} fill="#0891b2" listening={false} />
    </>
  );
}

