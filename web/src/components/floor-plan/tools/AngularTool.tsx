import { useEffect, useState } from 'react';
import { Circle, Line, Wedge } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';

/**
 * Three-click angular dimension authoring tool.
 *
 *  click 1 → vertex (corner of the angle)
 *  click 2 → "from" leg endpoint
 *  click 3 → "to" leg endpoint, commits an `AngularDimension` to the room
 *
 * The overlay paints whichever clicks have been made plus a translucent
 * wedge once both legs are in. Pressing Esc (handled by the workspace
 * shell) calls `resetAngularTool` to discard in-flight state.
 */
let vertex: WorldPoint | null = null;
let from: WorldPoint | null = null;
let cursor: WorldPoint | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const angularTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (!vertex) {
      const p = ctx.snapDetail(world).point;
      vertex = p;
      cursor = p;
      emit();
      return;
    }
    if (!from) {
      const d = ctx.snapDetail(world, { from: vertex, angleLockDeg: 15 });
      const p = d.point;
      if (distance(vertex, p) < 50) return; // ignore double-click on vertex
      from = p;
      cursor = p;
      emit();
      return;
    }
    const d = ctx.snapDetail(world, { from: vertex, angleLockDeg: 15 });
    const p = d.point;
    if (distance(vertex, p) < 50) return;
    ds.addAngularDim(ctx.roomId, {
      id: newId('ang'),
      vertex: { ...vertex },
      from: { ...from },
      to: { ...p },
      radius: Math.min(distance(vertex, from), distance(vertex, p)) * 0.5,
    });
    vertex = null;
    from = null;
    cursor = null;
    ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
    emit();
  },
  onPointerMove: (world, ctx) => {
    if (vertex && from) {
      const d = ctx.snapDetail(world, { from: vertex, angleLockDeg: 15 });
      cursor = d.point;
      const a1 = Math.atan2(from.y - vertex.y, from.x - vertex.x);
      const a2 = Math.atan2(cursor.y - vertex.y, cursor.x - vertex.x);
      let sweep = ((a2 - a1) * 180) / Math.PI;
      if (sweep < 0) sweep += 360;
      const hud = snapHudFromResult(d);
      ctx.setHud({ length: null, angle: sweep, snap: hud.snap, snapBadge: hud.snapBadge });
    } else if (vertex) {
      const d = ctx.snapDetail(world, { from: vertex });
      cursor = d.point;
      const hud = snapHudFromResult(d);
      ctx.setHud({ length: null, angle: null, snap: hud.snap, snapBadge: hud.snapBadge });
    } else {
      const d = ctx.snapDetail(world);
      cursor = d.point;
      const hud = snapHudFromResult(d);
      ctx.setHud({ length: null, angle: null, snap: hud.snap, snapBadge: hud.snapBadge });
    }
    emit();
  },
  renderOverlay: () => <AngularOverlay />,
};

export function resetAngularTool() {
  vertex = null;
  from = null;
  cursor = null;
  emit();
}

function AngularOverlay() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!vertex) return null;
  if (!from) {
    // First click placed — show the vertex marker + a guide to the cursor.
    return (
      <>
        <Circle x={vertex.x} y={vertex.y} radius={50} fill="#475569" listening={false} />
        {cursor && (
          <Line
            points={[vertex.x, vertex.y, cursor.x, cursor.y]}
            stroke="#475569"
            strokeWidth={6}
            dash={[80, 60]}
            listening={false}
          />
        )}
      </>
    );
  }
  if (!cursor) return null;
  const a1 = Math.atan2(from.y - vertex.y, from.x - vertex.x);
  const a2 = Math.atan2(cursor.y - vertex.y, cursor.x - vertex.x);
  let sweep = ((a2 - a1) * 180) / Math.PI;
  if (sweep < 0) sweep += 360;
  const radius = Math.min(distance(vertex, from), distance(vertex, cursor)) * 0.5;
  return (
    <>
      <Line
        points={[vertex.x, vertex.y, from.x, from.y]}
        stroke="#475569"
        strokeWidth={6}
        listening={false}
      />
      <Line
        points={[vertex.x, vertex.y, cursor.x, cursor.y]}
        stroke="#475569"
        strokeWidth={6}
        dash={[80, 60]}
        listening={false}
      />
      <Wedge
        x={vertex.x}
        y={vertex.y}
        radius={radius}
        angle={sweep}
        rotation={(a1 * 180) / Math.PI}
        fill="rgba(71, 85, 105, 0.18)"
        stroke="#475569"
        strokeWidth={6}
        listening={false}
      />
      <Circle x={vertex.x} y={vertex.y} radius={50} fill="#475569" listening={false} />
      <Circle x={from.x} y={from.y} radius={40} fill="#475569" listening={false} />
    </>
  );
}
