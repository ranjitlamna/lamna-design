import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import { toast } from 'sonner';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { distance, angleDeg } from './geometry';
import { snapHudFromResult } from '../../../lib/planSnaps';

/** Endpoint-matching tolerance for loop closure / wall anchoring, mm. */
const CLOSE_TOL = 100;
/** Auto-ortho: snap the in-flight wall to 0/90/180/270° when within this many degrees. */
const ORTHO_TOL_DEG = 10;

interface WallChain {
  origin: WorldPoint;
  /** Was the chain origin attached to a pre-existing wall? */
  originAnchored: boolean;
  /** Wall ids committed in this chain, in order. */
  wallIds: string[];
  /** Snapshot of wall ids that existed before the chain started (anchor tests). */
  preChainWallIds: Set<string>;
}

interface WallToolState {
  start: WorldPoint | null;
  cursor: WorldPoint | null;
  /** True when the current cursor position is axis-locked. */
  orthoLocked: boolean;
  chain: WallChain | null;
}

const state: WallToolState = { start: null, cursor: null, orthoLocked: false, chain: null };
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

function distToSegment(p: WorldPoint, a: WorldPoint, b: WorldPoint): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby));
}

/** Is `p` on/near any wall in the given id set of the room? */
function pointNearWalls(p: WorldPoint, roomId: string, wallIds: Set<string>): boolean {
  const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
  if (!room) return false;
  return room.walls.some(
    (w) => wallIds.has(w.id) && distToSegment(p, w.start, w.end) <= CLOSE_TOL
  );
}

/**
 * SketchUp-style axis inference: when the segment from `from` to `to` is
 * within {@link ORTHO_TOL_DEG} of horizontal/vertical, project `to` onto the
 * exact axis. Strong snaps (endpoint / midpoint / intersection) win over
 * ortho — they return exact existing geometry.
 */
function applyOrtho(
  from: WorldPoint,
  to: WorldPoint,
  snapKind: string
): { point: WorldPoint; locked: boolean } {
  if (snapKind === 'endpoint' || snapKind === 'midpoint' || snapKind === 'intersection') {
    return { point: to, locked: false };
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { point: to, locked: false };
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180
  const nearest = Math.round(ang / 90) * 90; // -180,-90,0,90,180
  if (Math.abs(ang - nearest) > ORTHO_TOL_DEG) return { point: to, locked: false };
  const horizontal = nearest % 180 === 0;
  return {
    point: horizontal ? { x: to.x, y: from.y } : { x: from.x, y: to.y },
    locked: true,
  };
}

function beginChainIfNeeded(roomId: string, origin: WorldPoint) {
  if (state.chain) return;
  const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
  const preIds = new Set<string>(room?.walls.map((w) => w.id) ?? []);
  state.chain = {
    origin,
    originAnchored: pointNearWalls(origin, roomId, preIds),
    wallIds: [],
    preChainWallIds: preIds,
  };
}

/**
 * After committing a chain wall ending at `end`, decide whether the chain now
 * encloses a space and should become its own room:
 *  - the chain returned to its own origin (self-closed loop, ≥3 walls), or
 *  - both chain ends are anchored on pre-existing walls (≥2 walls — an
 *    enclosure completed against existing structure).
 */
function maybeFormRoom(roomId: string, end: WorldPoint) {
  const chain = state.chain;
  if (!chain) return;
  const selfClosed = chain.wallIds.length >= 3 && distance(end, chain.origin) <= CLOSE_TOL;
  const anchoredClosed =
    !selfClosed &&
    chain.wallIds.length >= 2 &&
    chain.originAnchored &&
    pointNearWalls(end, roomId, chain.preChainWallIds);
  if (!selfClosed && !anchoredClosed) return;

  const ds = useDesignStore.getState();
  const newRoomId = ds.extractWallsToRoom(roomId, chain.wallIds);
  if (newRoomId) {
    const name = ds.state.rooms.find((r) => r.id === newRoomId)?.name ?? 'Room';
    toast.success(`Enclosed area detected — created "${name}".`);
  }
  // Chain consumed either way; stop drawing so the next click starts fresh.
  state.chain = null;
  state.start = null;
  state.cursor = null;
}

function commitChainWall(roomId: string, start: WorldPoint, end: WorldPoint) {
  const ds = useDesignStore.getState();
  const wallId = newId('wall');
  ds.addWall(roomId, {
    id: wallId,
    start,
    end,
    height: 2700,
    thickness: 150,
  });
  beginChainIfNeeded(roomId, start);
  state.chain?.wallIds.push(wallId);
  // Continue chaining from the endpoint unless this commit closed a loop.
  state.start = end;
  state.cursor = end;
  maybeFormRoom(roomId, end);
  emit();
}

/**
 * Two-click wall placement. First click sets the start, the second click
 * commits a wall to the active room and starts a new wall from the
 * end-point (sketch-style chained drawing). Closed loops are extracted into
 * a new room. ESC cancels.
 */
export const wallTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    if (state.start === null) {
      const d0 = ctx.snapDetail(world);
      state.start = d0.point;
      state.cursor = d0.point;
      state.orthoLocked = false;
      beginChainIfNeeded(ctx.roomId, d0.point);
      const h0 = snapHudFromResult(d0);
      ctx.setHud({ length: null, angle: null, snap: h0.snap, snapBadge: h0.snapBadge });
      emit();
      return;
    }
    const d = ctx.snapDetail(world, { from: state.start });
    const o = applyOrtho(state.start, d.point, d.kind);
    if (distance(state.start, o.point) < 50) {
      // Too close - treat as cancel.
      state.start = null;
      state.chain = null;
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
      emit();
      return;
    }
    commitChainWall(ctx.roomId, state.start, o.point);
  },
  onPointerMove: (world, ctx) => {
    if (state.start) {
      const d = ctx.snapDetail(world, { from: state.start });
      const o = applyOrtho(state.start, d.point, d.kind);
      state.cursor = o.point;
      state.orthoLocked = o.locked;
      const len = distance(state.start, o.point);
      const ang = angleDeg(state.start, o.point);
      const hud = snapHudFromResult(d);
      ctx.setHud({
        length: len,
        angle: ang,
        snap: o.locked ? '⊥ Axis' : hud.snap,
        snapBadge: o.locked ? null : hud.snapBadge,
      });
    } else {
      const d = ctx.snapDetail(world);
      state.cursor = world;
      state.orthoLocked = false;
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
  state.orthoLocked = false;
  state.chain = null;
  emit();
}

/** Set in-flight wall endpoint to exactly `mm` from start along current direction. */
export function applyWallLengthMm(mm: number): boolean {
  if (!state.start) return false;
  const ref = state.cursor ?? { x: state.start.x + mm, y: state.start.y };
  let dx = ref.x - state.start.x;
  let dy = ref.y - state.start.y;
  if (dx === 0 && dy === 0) {
    dx = 1;
    dy = 0;
  }
  // Typed lengths are exact intents — snap the direction to the nearest axis
  // when it's within tolerance so "3000 ⏎" never produces a 178° wall.
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const nearest = Math.round(ang / 90) * 90;
  if (Math.abs(ang - nearest) <= ORTHO_TOL_DEG) {
    const rad = (nearest * Math.PI) / 180;
    dx = Math.cos(rad);
    dy = Math.sin(rad);
  }
  const len = Math.hypot(dx, dy) || 1;
  state.cursor = {
    x: state.start.x + (dx / len) * mm,
    y: state.start.y + (dy / len) * mm,
  };
  emit();
  return true;
}

/** VCB Enter — commit wall at typed length (mm). */
export function commitWallLengthMm(roomId: string, mm: number): boolean {
  if (!applyWallLengthMm(mm) || !state.start || !state.cursor) return false;
  if (distance(state.start, state.cursor) < 50) return false;
  commitChainWall(roomId, state.start, state.cursor);
  return true;
}

export function isWallToolDrawing(): boolean {
  return state.start !== null;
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
        stroke={state.orthoLocked ? '#dc2626' : '#10b981'}
        strokeWidth={20}
        opacity={0.55}
        listening={false}
        lineCap="round"
        dash={[40, 20]}
      />
      <Circle x={state.start.x} y={state.start.y} radius={30} fill="#10b981" listening={false} />
      <Circle
        x={state.cursor.x}
        y={state.cursor.y}
        radius={20}
        stroke={state.orthoLocked ? '#dc2626' : '#10b981'}
        strokeWidth={6}
        listening={false}
      />
    </>
  );
}
