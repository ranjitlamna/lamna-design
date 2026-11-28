import { useEffect, useState } from 'react';
import { Arc, Circle, Line } from 'react-konva';
import {
  filletSegments,
  offsetSegment,
  sampleSpline,
  trimSegment,
  extendSegment,
  type Segment,
} from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { newId } from '../../../lib/ids';
import type { DraftEntity, DraftLine, DraftPolyline, Wall } from '@lamna/types';
import type { ToolHandler, WorldPoint } from './types';
import { distance } from './geometry';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

interface PolyState {
  points: WorldPoint[];
  cursor: WorldPoint | null;
  closed: boolean;
}

const polyState: PolyState = { points: [], cursor: null, closed: false };
const lineState: { start: WorldPoint | null; cursor: WorldPoint | null } = {
  start: null,
  cursor: null,
};
const offsetState: { source: { kind: 'wall' | 'draft'; id: string; seg: Segment } | null } = {
  source: null,
};
const filletState: { first: { kind: 'wall' | 'draft'; id: string; seg: Segment } | null } = {
  first: null,
};
const trimState: { cutter: { id: string; seg: Segment } | null } = { cutter: null };
const extendState: { boundary: { id: string; seg: Segment } | null } = { boundary: null };
const arcState: { center: WorldPoint | null; start: WorldPoint | null; cursor: WorldPoint | null } = {
  center: null,
  start: null,
  cursor: null,
};
const leaderState: { anchor: WorldPoint | null; cursor: WorldPoint | null } = { anchor: null, cursor: null };

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

/** Pick the wall (or draft line) closest to `world` within a screen tolerance. */
function pickSegment(world: WorldPoint): { kind: 'wall' | 'draft'; id: string; seg: Segment } | null {
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find((r) => r.id === ds.state.rooms[0]?.id); // active room
  if (!room) return null;
  const TOL = 200; // mm picking radius
  type Hit = { kind: 'wall' | 'draft'; id: string; seg: Segment; d: number };
  let best: Hit | null = null;
  const consider = (kind: 'wall' | 'draft', id: string, seg: Segment) => {
    const d = distancePointSegment(world, seg);
    if (d < TOL && (!best || d < best.d)) best = { kind, id, seg, d };
  };
  for (const w of room.walls) consider('wall', w.id, { start: w.start, end: w.end });
  for (const d of room.drafts ?? []) {
    if (d.kind === 'line') consider('draft', d.id, { start: d.start, end: d.end });
    if (d.kind === 'polyline') {
      for (let i = 0; i < d.points.length - 1; i += 1) {
        consider('draft', d.id, { start: d.points[i]!, end: d.points[i + 1]! });
      }
    }
  }
  const hit = best as Hit | null;
  return hit ? { kind: hit.kind, id: hit.id, seg: hit.seg } : null;
}

function distancePointSegment(p: WorldPoint, seg: Segment): number {
  const r = { x: seg.end.x - seg.start.x, y: seg.end.y - seg.start.y };
  const l2 = r.x * r.x + r.y * r.y;
  if (l2 < 1) return distance(p, seg.start);
  let t = ((p.x - seg.start.x) * r.x + (p.y - seg.start.y) * r.y) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (seg.start.x + r.x * t), p.y - (seg.start.y + r.y * t));
}

/** Replace the underlying primitive (wall or draft line) with a rewritten segment. */
function commitSegment(kind: 'wall' | 'draft', id: string, roomId: string, next: Segment) {
  const ds = useDesignStore.getState();
  if (kind === 'wall') {
    const w = ds.state.rooms.find((r) => r.id === roomId)?.walls.find((x) => x.id === id);
    if (w) ds.updateWall(roomId, id, { start: next.start, end: next.end } as Partial<Wall>);
  } else {
    const room = ds.state.rooms.find((r) => r.id === roomId);
    const d = room?.drafts?.find((x) => x.id === id);
    if (d?.kind === 'line') {
      ds.updateDraft(roomId, id, { start: next.start, end: next.end } as Partial<DraftLine>);
    }
  }
}

// ---------------------------------------------------------------------------
// Draft Line — two-click, commits a `DraftLine`
// ---------------------------------------------------------------------------

export const draftLineTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (!lineState.start) {
      lineState.start = world;
      lineState.cursor = world;
      emit();
      return;
    }
    if (distance(lineState.start, world) < 5) {
      lineState.start = null;
      emit();
      return;
    }
    ds.addDraft(ctx.roomId, {
      kind: 'line',
      id: newId('line'),
      start: lineState.start,
      end: world,
      color: '#0ea5e9',
    });
    lineState.start = world; // chain like the wall tool
    emit();
  },
  onPointerMove: (world, ctx) => {
    lineState.cursor = world;
    if (lineState.start) {
      ctx.setHud({ length: distance(lineState.start, world), angle: null, snap: 'line' });
    }
    emit();
  },
  renderOverlay: () => <DraftLineOverlay />,
};

export function resetDraftLineTool() {
  lineState.start = null;
  lineState.cursor = null;
  emit();
}

// ---------------------------------------------------------------------------
// Draft Polyline — multi-click + double-click commits as a polyline draft
// ---------------------------------------------------------------------------

export const draftPolylineTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const last = polyState.points[polyState.points.length - 1];
    if (last && distance(last, world) < 50 && polyState.points.length >= 2) {
      ds.addDraft(ctx.roomId, {
        kind: 'polyline',
        id: newId('pl'),
        points: polyState.points.slice(),
        closed: polyState.closed,
        color: '#a855f7',
      });
      polyState.points = [];
      polyState.cursor = null;
      polyState.closed = false;
      emit();
      return;
    }
    polyState.points.push(world);
    emit();
  },
  onPointerMove: (world, ctx) => {
    polyState.cursor = world;
    ctx.setHud({ length: null, angle: null, snap: `${polyState.points.length} pts` });
    emit();
  },
  renderOverlay: () => <DraftPolyOverlay />,
};

export function resetDraftPolylineTool() {
  polyState.points = [];
  polyState.cursor = null;
  polyState.closed = false;
  emit();
}

// ---------------------------------------------------------------------------
// Draft Spline — Catmull-Rom control points; close near start to commit
// ---------------------------------------------------------------------------

const splineState = { points: [] as WorldPoint[], cursor: null as WorldPoint | null };

export const draftSplineTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const first = splineState.points[0];
    if (first && splineState.points.length >= 2 && distance(first, world) < 50) {
      ds.addDraft(ctx.roomId, {
        kind: 'spline',
        id: newId('spl'),
        points: splineState.points.slice(),
        color: '#22c55e',
        resolution: 8,
      });
      splineState.points = [];
      splineState.cursor = null;
      emit();
      return;
    }
    const last = splineState.points[splineState.points.length - 1];
    const d = ctx.snapDetail(world, last ? { from: last } : undefined);
    splineState.points.push(d.point);
    emit();
  },
  onPointerMove: (world, ctx) => {
    const last = splineState.points[splineState.points.length - 1];
    const d = ctx.snapDetail(world, last ? { from: last } : undefined);
    splineState.cursor = d.point;
    ctx.setHud({ length: null, angle: null, snap: `${splineState.points.length} spline pts` });
    emit();
  },
  renderOverlay: () => <DraftSplineOverlay />,
};

export function resetDraftSplineTool() {
  splineState.points = [];
  splineState.cursor = null;
  emit();
}

/** VCB: `x,y` places next spline control point (mm). */
export function commitSplineVcbPoint(raw: string, roomId: string): boolean {
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 2 || !parts.every((n) => Number.isFinite(n))) return false;
  splineState.points.push({ x: parts[0]!, y: parts[1]! });
  emit();
  return true;
}

function DraftSplineOverlay() {
  useTick();
  if (splineState.points.length === 0 && !splineState.cursor) return null;
  const ctrl = splineState.points;
  const preview =
    ctrl.length >= 2
      ? sampleSpline(
          ctrl.concat(splineState.cursor ? [splineState.cursor] : []),
          6
        )
      : ctrl;
  const flat = preview.flatMap((p) => [p.x, p.y]);
  return (
    <>
      {flat.length >= 4 ? (
        <Line points={flat} stroke="#22c55e" strokeWidth={30} tension={0} listening={false} opacity={0.8} />
      ) : null}
      {ctrl.map((p, i) => (
        <Circle key={i} x={p.x} y={p.y} radius={22} fill="#22c55e" listening={false} />
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Hatch — same as polyline but auto-closes and seeds a solid fill
// ---------------------------------------------------------------------------

export const hatchTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const last = polyState.points[polyState.points.length - 1];
    if (last && distance(last, world) < 50 && polyState.points.length >= 3) {
      const pl: DraftPolyline = {
        kind: 'polyline',
        id: newId('hatch'),
        points: polyState.points.slice(),
        closed: true,
        color: '#94a3b8',
        hatch: { pattern: 'hatch_45', color: '#94a3b8', opacity: 0.35 },
      };
      ds.addDraft(ctx.roomId, pl as DraftEntity);
      polyState.points = [];
      polyState.cursor = null;
      polyState.closed = false;
      emit();
      return;
    }
    polyState.points.push(world);
    polyState.closed = true;
    emit();
  },
  onPointerMove: (world, ctx) => {
    polyState.cursor = world;
    ctx.setHud({ length: null, angle: null, snap: `${polyState.points.length} hatch pts` });
    emit();
  },
  renderOverlay: () => <DraftPolyOverlay closed />,
};

export function resetHatchTool() {
  polyState.points = [];
  polyState.cursor = null;
  polyState.closed = false;
  emit();
}

// ---------------------------------------------------------------------------
// Offset — pick a segment, click to set distance + side
// ---------------------------------------------------------------------------

export const offsetTool: ToolHandler = {
  cursor: 'copy',
  onPointerDown: (world, ctx) => {
    if (!offsetState.source) {
      const pick = pickSegment(world);
      if (!pick) return;
      offsetState.source = pick;
      ctx.setHud({ length: null, angle: null, snap: 'pick offset side' });
      emit();
      return;
    }
    const seg = offsetState.source.seg;
    const d = signedPerpDistance(world, seg);
    if (Math.abs(d) < 1) return;
    const offset = offsetSegment(seg, d);
    const ds = useDesignStore.getState();
    ds.addDraft(ctx.roomId, {
      kind: 'line',
      id: newId('offset'),
      start: offset.start,
      end: offset.end,
      color: '#22c55e',
    });
    offsetState.source = null;
    ctx.setHud({ length: null, angle: null, snap: null });
    emit();
  },
  onPointerMove: (world, ctx) => {
    if (offsetState.source) {
      const d = signedPerpDistance(world, offsetState.source.seg);
      ctx.setHud({ length: Math.abs(d), angle: null, snap: 'offset' });
    }
    emit();
  },
  renderOverlay: () => <OffsetOverlay />,
};

export function resetOffsetTool() {
  offsetState.source = null;
  emit();
}

function signedPerpDistance(p: WorldPoint, seg: Segment): number {
  const dx = seg.end.x - seg.start.x;
  const dy = seg.end.y - seg.start.y;
  const len = Math.hypot(dx, dy) || 1;
  // CCW perpendicular dot — matches `perpLeft` so positive = left side.
  return ((-dy) * (p.x - seg.start.x) + dx * (p.y - seg.start.y)) / len;
}

// ---------------------------------------------------------------------------
// Fillet — pick two segments, type radius (default 100mm) into prompt
// ---------------------------------------------------------------------------

const DEFAULT_FILLET_RADIUS_MM = 100;

export const filletTool: ToolHandler = {
  cursor: 'cell',
  onPointerDown: (world, ctx) => {
    const pick = pickSegment(world);
    if (!pick) return;
    if (!filletState.first) {
      filletState.first = pick;
      ctx.setHud({ length: null, angle: null, snap: 'pick 2nd' });
      emit();
      return;
    }
    if (filletState.first.id === pick.id) return;
    const radiusStr = window.prompt('Fillet radius (mm)?', String(DEFAULT_FILLET_RADIUS_MM));
    const radius = Number(radiusStr);
    if (!Number.isFinite(radius) || radius <= 0) {
      filletState.first = null;
      emit();
      return;
    }
    const result = filletSegments(filletState.first.seg, pick.seg, radius);
    if (!result) {
      window.alert('Could not fillet — segments may not share a corner or radius is too large.');
      filletState.first = null;
      emit();
      return;
    }
    commitSegment(filletState.first.kind, filletState.first.id, ctx.roomId, result.a);
    commitSegment(pick.kind, pick.id, ctx.roomId, result.b);
    const ds = useDesignStore.getState();
    ds.addDraft(ctx.roomId, {
      kind: 'arc',
      id: newId('fillet'),
      center: result.arc.center,
      radius: result.arc.radius,
      startAngle: result.arc.startAngle,
      endAngle: result.arc.endAngle,
      color: '#f59e0b',
    });
    filletState.first = null;
    ctx.setHud({ length: null, angle: null, snap: null });
    emit();
  },
  renderOverlay: () => <FilletOverlay />,
};

export function resetFilletTool() {
  filletState.first = null;
  emit();
}

// ---------------------------------------------------------------------------
// Trim — pick a cutter, then click the segment piece you want removed
// ---------------------------------------------------------------------------

export const trimTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const pick = pickSegment(world);
    if (!pick) return;
    if (!trimState.cutter) {
      trimState.cutter = { id: pick.id, seg: pick.seg };
      ctx.setHud({ length: null, angle: null, snap: 'pick target' });
      emit();
      return;
    }
    if (trimState.cutter.id === pick.id) {
      trimState.cutter = null;
      emit();
      return;
    }
    const next = trimSegment(pick.seg, trimState.cutter.seg, world);
    commitSegment(pick.kind, pick.id, ctx.roomId, next);
    trimState.cutter = null;
    ctx.setHud({ length: null, angle: null, snap: null });
    emit();
  },
  renderOverlay: () => <TrimOverlay />,
};

export function resetTrimTool() {
  trimState.cutter = null;
  emit();
}

function angleDeg(c: WorldPoint, p: WorldPoint): number {
  return (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Extend — pick a boundary, then click the segment end to grow onto it
// ---------------------------------------------------------------------------

export const extendTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const pick = pickSegment(world);
    if (!pick) return;
    if (!extendState.boundary) {
      extendState.boundary = { id: pick.id, seg: pick.seg };
      ctx.setHud({ length: null, angle: null, snap: 'pick target' });
      emit();
      return;
    }
    if (extendState.boundary.id === pick.id) {
      extendState.boundary = null;
      emit();
      return;
    }
    const next = extendSegment(pick.seg, extendState.boundary.seg, world);
    commitSegment(pick.kind, pick.id, ctx.roomId, next);
    extendState.boundary = null;
    ctx.setHud({ length: null, angle: null, snap: null });
    emit();
  },
  renderOverlay: () => <TrimOverlay />,
};

export function resetExtendTool() {
  extendState.boundary = null;
  emit();
}

// ---------------------------------------------------------------------------
// Draft Arc — center → start (radius) → end angle
// ---------------------------------------------------------------------------

export const draftArcTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (!arcState.center) {
      arcState.center = world;
      arcState.cursor = world;
      emit();
      return;
    }
    if (!arcState.start) {
      arcState.start = world;
      arcState.cursor = world;
      ctx.setHud({ length: distance(arcState.center, world), angle: null, snap: 'arc' });
      emit();
      return;
    }
    const radius = distance(arcState.center, arcState.start);
    if (radius < 5) {
      resetDraftArcTool();
      return;
    }
    ds.addDraft(ctx.roomId, {
      kind: 'arc',
      id: newId('arc'),
      center: arcState.center,
      radius,
      startAngle: angleDeg(arcState.center, arcState.start),
      endAngle: angleDeg(arcState.center, world),
      color: '#f59e0b',
    });
    resetDraftArcTool();
    ctx.setHud({ length: null, angle: null, snap: null });
  },
  onPointerMove: (world) => {
    arcState.cursor = world;
    emit();
  },
  renderOverlay: () => <DraftArcOverlay />,
};

export function resetDraftArcTool() {
  arcState.center = null;
  arcState.start = null;
  arcState.cursor = null;
  emit();
}

// ---------------------------------------------------------------------------
// Leader note — anchor then text position
// ---------------------------------------------------------------------------

export const leaderTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    if (!leaderState.anchor) {
      leaderState.anchor = world;
      leaderState.cursor = world;
      emit();
      return;
    }
    const id = newId('ldr');
    ds.addLeader(ctx.roomId, {
      id,
      anchor: leaderState.anchor,
      textPos: world,
      text: 'Note',
    });
    const workspace = useWorkspaceStore.getState();
    workspace.select({ kind: 'comment', parentId: ctx.roomId, id });
    resetLeaderTool();
    ctx.setHud({ length: null, angle: null, snap: null });
  },
  onPointerMove: (world) => {
    leaderState.cursor = world;
    emit();
  },
  renderOverlay: () => <LeaderOverlay />,
};

export function resetLeaderTool() {
  leaderState.anchor = null;
  leaderState.cursor = null;
  emit();
}

// ---------------------------------------------------------------------------
// Area tag — one click
// ---------------------------------------------------------------------------

export const areaTagTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    useDesignStore.getState().addAreaTag(ctx.roomId, {
      id: newId('area'),
      position: world,
      name: 'Area',
    });
    ctx.setHud({ length: null, angle: null, snap: null });
  },
};

export function resetAreaTagTool() {
  /* stateless */
}

// ---------------------------------------------------------------------------
// Konva overlays
// ---------------------------------------------------------------------------

function useTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
}

function DraftLineOverlay() {
  useTick();
  if (!lineState.start || !lineState.cursor) return null;
  return (
    <>
      <Line
        points={[lineState.start.x, lineState.start.y, lineState.cursor.x, lineState.cursor.y]}
        stroke="#0ea5e9"
        strokeWidth={4}
        dash={[20, 14]}
        listening={false}
      />
      <Circle x={lineState.start.x} y={lineState.start.y} radius={14} fill="#0ea5e9" listening={false} />
    </>
  );
}

function DraftPolyOverlay({ closed = false }: { closed?: boolean }) {
  useTick();
  if (polyState.points.length === 0) return null;
  const pts: number[] = [];
  polyState.points.forEach((p) => pts.push(p.x, p.y));
  if (polyState.cursor) pts.push(polyState.cursor.x, polyState.cursor.y);
  return (
    <>
      <Line
        points={pts}
        stroke={closed ? '#94a3b8' : '#a855f7'}
        strokeWidth={4}
        dash={[16, 10]}
        listening={false}
        closed={closed && polyState.points.length >= 3}
        fill={closed ? 'rgba(148,163,184,0.20)' : undefined}
      />
      {polyState.points.map((p, i) => (
        <Circle key={i} x={p.x} y={p.y} radius={14} fill="#a855f7" listening={false} />
      ))}
    </>
  );
}

function OffsetOverlay() {
  useTick();
  if (!offsetState.source) return null;
  const seg = offsetState.source.seg;
  return (
    <Line
      points={[seg.start.x, seg.start.y, seg.end.x, seg.end.y]}
      stroke="#22c55e"
      strokeWidth={6}
      opacity={0.6}
      listening={false}
    />
  );
}

function FilletOverlay() {
  useTick();
  if (!filletState.first) return null;
  const seg = filletState.first.seg;
  return (
    <Line
      points={[seg.start.x, seg.start.y, seg.end.x, seg.end.y]}
      stroke="#f59e0b"
      strokeWidth={6}
      opacity={0.6}
      listening={false}
    />
  );
}

function TrimOverlay() {
  useTick();
  if (!trimState.cutter && !extendState.boundary) return null;
  const seg = trimState.cutter?.seg ?? extendState.boundary?.seg;
  if (!seg) return null;
  return (
    <Line
      points={[seg.start.x, seg.start.y, seg.end.x, seg.end.y]}
      stroke="#ef4444"
      strokeWidth={6}
      opacity={0.6}
      dash={[24, 8]}
      listening={false}
    />
  );
}

function DraftArcOverlay() {
  useTick();
  if (!arcState.center) return null;
  const cursor = arcState.cursor ?? arcState.start;
  if (!cursor) {
    return <Circle x={arcState.center.x} y={arcState.center.y} radius={14} fill="#f59e0b" listening={false} />;
  }
  const r = distance(arcState.center, arcState.start ?? cursor);
  return (
    <>
      <Circle x={arcState.center.x} y={arcState.center.y} radius={14} fill="#f59e0b" listening={false} />
      {r > 1 ? (
        <Circle
          x={arcState.center.x}
          y={arcState.center.y}
          radius={r}
          stroke="#f59e0b"
          strokeWidth={4}
          dash={[16, 10]}
          listening={false}
        />
      ) : null}
    </>
  );
}

function LeaderOverlay() {
  useTick();
  if (!leaderState.anchor || !leaderState.cursor) return null;
  return (
    <Line
      points={[leaderState.anchor.x, leaderState.anchor.y, leaderState.cursor.x, leaderState.cursor.y]}
      stroke="#0f172a"
      strokeWidth={3}
      dash={[12, 8]}
      listening={false}
    />
  );
}

// ---------------------------------------------------------------------------
// Re-export Konva primitives needed by the renderer (kept here to avoid a
// circular dep on react-konva for the DraftLayer).
// ---------------------------------------------------------------------------
export { Arc, Circle, Line };
