import { useEffect, useState } from 'react';
import { Circle, Line } from 'react-konva';
import {
  bulgeFromThreePoints,
  sampleWall,
  signedBulgeFromRadius,
  wallLength,
} from '@lamna/parametric';
import type { Wall } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';

interface ArcWallState {
  start: WorldPoint | null;
  end: WorldPoint | null;
  cursor: WorldPoint | null;
}

const state: ArcWallState = { start: null, end: null, cursor: null };
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

function previewWall(start: WorldPoint, end: WorldPoint, bulge: number): Wall {
  return {
    id: 'preview',
    start,
    end,
    height: 2700,
    thickness: 150,
    shape: 'arc',
    arc: { bulge },
  };
}

function commitArcWall(roomId: string, start: WorldPoint, end: WorldPoint, bulge: number) {
  if (Math.abs(bulge) < 1) return false;
  const ds = useDesignStore.getState();
  ds.addWall(roomId, {
    id: newId('wall'),
    start,
    end,
    height: 2700,
    thickness: 150,
    shape: 'arc',
    arc: { bulge },
  });
  state.start = null;
  state.end = null;
  state.cursor = null;
  emit();
  return true;
}

/**
 * Three-point arc wall: start → end (chord) → point on arc.
 * After the chord, VCB radius commits the minor arc on the cursor side.
 */
export const arcWallTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const d = ctx.snapDetail(world, state.start ? { from: state.start } : undefined);
    if (!state.start) {
      state.start = d.point;
      state.cursor = d.point;
      const h0 = snapHudFromResult(d);
      ctx.setHud({ length: null, angle: null, snap: h0.snap, snapBadge: h0.snapBadge });
      emit();
      return;
    }
    if (!state.end) {
      if (distance(state.start, d.point) < 50) return;
      state.end = d.point;
      state.cursor = d.point;
      ctx.setHud({
        length: distance(state.start, d.point),
        angle: null,
        snap: 'apex or type radius',
        snapBadge: snapHudFromResult(d).snapBadge,
      });
      emit();
      return;
    }
    const bulge = bulgeFromThreePoints(state.start, state.end, d.point);
    if (bulge == null) return;
    commitArcWall(ctx.roomId, state.start, state.end, bulge);
    ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
  },
  onPointerMove: (world, ctx) => {
    const from = state.end ?? state.start ?? undefined;
    const d = ctx.snapDetail(world, from ? { from } : undefined);
    state.cursor = d.point;
    if (state.start && !state.end) {
      ctx.setHud({
        length: distance(state.start, d.point),
        angle: null,
        snap: snapHudFromResult(d).snap,
        snapBadge: snapHudFromResult(d).snapBadge,
      });
    } else if (state.start && state.end) {
      const bulge = bulgeFromThreePoints(state.start, state.end, d.point);
      const draft = bulge != null ? previewWall(state.start, state.end, bulge) : null;
      ctx.setHud({
        length: draft ? wallLength(draft) : distance(state.start, state.end),
        angle: null,
        snap: bulge != null ? `R-bulge ${Math.round(bulge)}` : 'collinear',
        snapBadge: snapHudFromResult(d).snapBadge,
      });
    } else {
      ctx.setHud({
        length: null,
        angle: null,
        snap: snapHudFromResult(d).snap,
        snapBadge: snapHudFromResult(d).snapBadge,
      });
    }
    emit();
  },
  renderOverlay: () => <ArcWallOverlay />,
};

export function resetArcWallTool() {
  state.start = null;
  state.end = null;
  state.cursor = null;
  emit();
}

/** VCB Enter — typed radius (mm) after chord is set. Sign from cursor side of chord. */
export function commitArcWallRadiusMm(roomId: string, radius: number): boolean {
  if (!state.start || !state.end || !(radius > 0)) return false;
  const side = state.cursor ?? {
    x: (state.start.x + state.end.x) / 2,
    y: (state.start.y + state.end.y) / 2 + 1,
  };
  const bulge = signedBulgeFromRadius(state.start, state.end, radius, side);
  if (bulge == null) return false;
  return commitArcWall(roomId, state.start, state.end, bulge);
}

export function isArcWallToolDrawing(): boolean {
  return state.start !== null;
}

function ArcWallOverlay() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!state.start) return null;
  const cursor = state.cursor ?? state.end ?? state.start;
  const pts: number[] = [];
  if (state.end) {
    const bulge = bulgeFromThreePoints(state.start, state.end, cursor);
    if (bulge != null) {
      for (const p of sampleWall(previewWall(state.start, state.end, bulge), 32)) {
        pts.push(p.x, p.y);
      }
    } else {
      pts.push(state.start.x, state.start.y, state.end.x, state.end.y);
    }
  } else {
    pts.push(state.start.x, state.start.y, cursor.x, cursor.y);
  }
  return (
    <>
      <Line points={pts} stroke="#10b981" strokeWidth={20} opacity={0.55} listening={false} lineCap="round" dash={[40, 20]} />
      <Circle x={state.start.x} y={state.start.y} radius={30} fill="#10b981" listening={false} />
      {state.end ? <Circle x={state.end.x} y={state.end.y} radius={24} fill="#10b981" listening={false} /> : null}
      <Circle x={cursor.x} y={cursor.y} radius={20} stroke="#10b981" strokeWidth={6} listening={false} />
    </>
  );
}
