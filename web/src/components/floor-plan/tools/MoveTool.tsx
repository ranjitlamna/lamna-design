import { moduleCopyRefusal } from '../../../lib/catalogPlacement';
import { newId } from '../../../lib/ids';
import { useEffect, useState } from 'react';
import { Circle, Group, Line, Rect } from 'react-konva';
import { PlanText as Text } from '../PlanText';
import { groupDesignHistory, temporalStore, useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore, type Selection } from '../../../stores/workspace.store';
import type { Space } from '@lamna/types';
import { openingPlacementError, solveCassowary } from '@lamna/parametric';
import { produce } from 'immer';
import { toast } from 'sonner';
import { placeModule, placementWarningsField } from '../../../lib/modulePlacement';
import { snapHudFromResult } from '../../../lib/planSnaps';
import type { ToolHandler, WorldPoint } from './types';
import { distance, slideOpeningPosition, wallAxis } from './geometry';

interface OpeningStart {
  position: number;
  wallId: string;
  width: number;
}

type MovePhase = 'pick' | 'place';
let phase: MovePhase = 'pick';
let origin: WorldPoint | null = null;
let cursor: WorldPoint | null = null;
let axisLock: 'x' | 'y' | null = null;
let moving: Selection[] = [];
let startPositions = new Map<string, { x: number; y: number; orientation?: number }>();
let openingStarts = new Map<string, OpeningStart>();
let wallStarts = new Map<string, { start: WorldPoint; end: WorldPoint }>();
let activeRoomId: string | null = null;
let needsDirection = false;
let copyMode = false;
let pendingCopy = false;
let shiftDirection: WorldPoint | null = null;
let lastCabinetMove: {
  roomId: string;
  cabinetId: string;
  start: WorldPoint;
  direction: WorldPoint;
  destination: WorldPoint;
} | null = null;

export function clearMoveCorrection() {
  lastCabinetMove = null;
}

export function canCorrectCabinetMove(roomId: string) {
  const move = lastCabinetMove;
  const state = useDesignStore.getState();
  if (!move || move.roomId !== roomId || state.workflowLocked) return false;
  const cabinet = state.state.rooms.find(room => room.id === roomId)?.modules.find(module => module.id === move.cabinetId);
  return cabinet?.x === move.destination.x && cabinet.y === move.destination.y;
}

function correctCabinetMove(roomId: string, mm: number) {
  const move = lastCabinetMove;
  if (!move || !canCorrectCabinetMove(roomId)) return false;
  const store = useDesignStore.getState();
  const room = store.state.rooms.find(room => room.id === roomId);
  const cabinet = room?.modules.find(module => module.id === move.cabinetId);
  if (!room || !cabinet) return false;
  const placed = placeModule({
    desired: { x: move.start.x + move.direction.x * mm, y: move.start.y + move.direction.y * mm },
    width: cabinet.width, depth: cabinet.depth, orientation: cabinet.orientation,
    room, ignoreId: cabinet.id, candidateType: cabinet.type,
    wallSnapMm: 0, suppressCornerSnap: true,
  });
  const history = temporalStore.getState();
  if (history.isTracking) history.pause();
  try {
    store.updateModule(roomId, cabinet.id, { x: placed.x, y: placed.y, ...placementWarningsField(placed) });
  } finally {
    if (history.isTracking) history.resume();
  }
  lastCabinetMove = { ...move, destination: { x: placed.x, y: placed.y } };
  return true;
}
let moveContext: Parameters<NonNullable<ToolHandler['onPointerMove']>>[1] | null = null;

function placementRoom(room: Space): Space {
  if (copyMode || moving.length < 2) return room;
  const movingCabinets = new Set(moving.filter(item => item.kind === 'module').map(item => item.id));
  return { ...room, modules: room.modules.filter(module => !movingCabinets.has(module.id)) };
}

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

function selectionIds(items: Selection[]): string[] {
  return items.map((s) => `${s.kind}|${s.id}|${s.parentId ?? ''}`);
}

function captureStartPositions(roomId: string) {
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find((r) => r.id === roomId);
  if (!room) return;
  startPositions = new Map();
  openingStarts = new Map();
  wallStarts = new Map();
  for (const sel of moving) {
    if (sel.kind === 'module') {
      const m = room.modules.find((x) => x.id === sel.id);
      if (m) startPositions.set(sel.id, { x: m.x, y: m.y, orientation: m.orientation });
    } else if (sel.kind === 'wall') {
      const w = room.walls.find((x) => x.id === sel.id);
      if (w) wallStarts.set(sel.id, { start: { ...w.start }, end: { ...w.end } });
    } else if (sel.kind === 'column') {
      const c = room.columns?.find((x) => x.id === sel.id);
      if (c) startPositions.set(sel.id, { x: c.x, y: c.y });
    } else if (sel.kind === 'door') {
      const d = room.doors?.find((x) => x.id === sel.id);
      if (d) openingStarts.set(sel.id, { position: d.position, wallId: d.wallId, width: d.width });
    } else if (sel.kind === 'window') {
      const w = room.windows?.find((x) => x.id === sel.id);
      if (w) openingStarts.set(sel.id, { position: w.position, wallId: w.wallId, width: w.width });
    }
  }
}

/** One zundo step for all entities in the current move. */
function applyDeltaAtomic(roomId: string, dx: number, dy: number) {
  const state = useDesignStore.getState();
  const original = state.state.rooms.find(room => room.id === roomId);
  if (!original || state.workflowLocked) return false;
  const obstacles = placementRoom(original);
  let blocked = false;
  const room = produce(original, room => {
    for (const sel of moving) {
      if (sel.kind === 'module') {
        const start = startPositions.get(sel.id);
        if (!start) continue;
        const m = room.modules.find((x) => x.id === sel.id);
        if (!m) continue;
        const placed = placeModule({
          desired: { x: start.x + dx, y: start.y + dy },
          width: m.width,
          depth: m.depth,
          orientation: m.orientation,
          room: moving.length > 1 ? { ...room, modules: obstacles.modules } : room,
          ...(moving.length > 1 ? { wallSnapMm: 0, suppressCornerSnap: true } : {}),
          ignoreId: m.id,
          candidateType: m.type,
        });
        if (moving.length > 1 && (Math.abs(placed.x - start.x - dx) > 0.51 ||
            Math.abs(placed.y - start.y - dy) > 0.51)) blocked = true;
        m.x = moving.length > 1 ? start.x + Math.round(dx) : placed.x;
        m.y = moving.length > 1 ? start.y + Math.round(dy) : placed.y;
        Object.assign(m, placementWarningsField(placed));
      } else if (sel.kind === 'wall') {
        const seg = wallStarts.get(sel.id);
        if (!seg) continue;
        const w = room.walls.find((x) => x.id === sel.id);
        if (!w) continue;
        w.start = { x: seg.start.x + dx, y: seg.start.y + dy };
        w.end = { x: seg.end.x + dx, y: seg.end.y + dy };
      } else if (sel.kind === 'column') {
        const start = startPositions.get(sel.id);
        if (!start) continue;
        const col = room.columns?.find((x) => x.id === sel.id);
        if (!col) continue;
        col.x = start.x + dx;
        col.y = start.y + dy;
      } else if (sel.kind === 'door') {
        const start = openingStarts.get(sel.id);
        if (!start) continue;
        const wall = room.walls.find((w) => w.id === start.wallId);
        const door = room.doors?.find((d) => d.id === sel.id);
        if (!wall || !door) continue;
        door.position = slideOpeningPosition(wall, door.width, start.position, dx, dy);
      } else if (sel.kind === 'window') {
        const start = openingStarts.get(sel.id);
        if (!start) continue;
        const wall = room.walls.find((w) => w.id === start.wallId);
        const win = room.windows?.find((w) => w.id === sel.id);
        if (!wall || !win) continue;
        win.position = slideOpeningPosition(wall, win.width, start.position, dx, dy);
      }
    }
    if (room.constraints?.length && moving.some((sel) => sel.kind === 'wall')) {
      room.walls = solveCassowary(room.walls, room.constraints).walls;
    }
  });
  if (blocked) {
    toast.error("The selection cannot fit at that destination. Its spacing has been preserved.");
    return false;
  }
  for (const sel of moving) {
    if (sel.kind !== "door" && sel.kind !== "window") continue;
    const item = (sel.kind === "door" ? room.doors : room.windows)?.find(o => o.id === sel.id);
    const error = item && openingPlacementError(room, item, sel.kind);
    if (error) { toast.error(error); return false; }
  }
  if (original !== room) useDesignStore.setState(s => {
    s.state.rooms[s.state.rooms.findIndex(r => r.id === roomId)] = room;
    s.revision += 1;
  });
  return true;
}

export function toggleMoveCopy() {
  if (pendingCopy || phase !== "place" || moving.length !== 1 || moving[0].kind !== "module") return false;
  copyMode = !copyMode;
  toast.message(copyMode ? "Copy mode. Pick the destination for the copy." : "Move mode.");
  emit();
  return true;
}

async function copyCabinet(roomId: string, dx: number, dy: number) {
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find(room => room.id === roomId);
  const source = room?.modules.find(mod => mod.id === moving[0]?.id);
  if (!room || !source || ds.workflowLocked || pendingCopy) return;
  const gesture = moving;
  pendingCopy = true;
  const reason = source.catalogItemId ? await moduleCopyRefusal(source.catalogItemId) : undefined;
  if (gesture !== moving) return;
  pendingCopy = false;
  const current = useDesignStore.getState();
  if (reason) { toast.error(reason); return; }
  if (current.workflowLocked || current.state.rooms.find(candidate => candidate.id === roomId) !== room) {
    toast.error("The room changed while checking the catalogue. Start the copy again.");
    resetMoveTool();
    return;
  }
  const id = newId("module");
  const placed = placeModule({ desired: { x: source.x + dx, y: source.y + dy }, width: source.width,
    depth: source.depth, orientation: source.orientation, room, candidateType: source.type });
  const style = room.moduleStyles?.find(row => row.moduleId === source.id);
  groupDesignHistory(() => {
    current.addModule(roomId, { ...structuredClone(source), id, x: placed.x, y: placed.y, ...placementWarningsField(placed) });
    if (style && useDesignStore.getState().state.rooms.find(row => row.id === roomId)?.modules.some(module => module.id === id)) {
      current.setModuleStyle(roomId, { ...structuredClone(style), moduleId: id });
    }
  });
  resetMoveTool();
}

function commitMoveDelta(roomId: string, dx: number, dy: number) {
  if (copyMode) { void copyCabinet(roomId, dx, dy); return true; }
  if (!applyDeltaAtomic(roomId, dx, dy)) return false;
  resetMoveTool();
  return true;
}

function constrainedPointerDelta(point: WorldPoint, from: WorldPoint) {
  let dx = point.x - from.x;
  let dy = point.y - from.y;
  if (axisLock === 'x') dy = 0;
  else if (axisLock === 'y') dx = 0;
  else if (shiftDirection) {
    const along = dx * shiftDirection.x + dy * shiftDirection.y;
    dx = along * shiftDirection.x;
    dy = along * shiftDirection.y;
  }
  return constrainMoveDelta(dx, dy);
}

function constrainMoveDelta(dx: number, dy: number): { dx: number; dy: number } {
  const onlyOpenings = moving.length > 0 && moving.every((s) => s.kind === 'door' || s.kind === 'window');
  if (!onlyOpenings || !activeRoomId) return { dx, dy };
  const room = useDesignStore.getState().state.rooms.find((r) => r.id === activeRoomId);
  if (!room) return { dx, dy };
  let nx = 0;
  let ny = 0;
  let n = 0;
  for (const sel of moving) {
    const start = openingStarts.get(sel.id);
    if (!start) continue;
    const wall = room.walls.find((w) => w.id === start.wallId);
    const axis = wall ? wallAxis(wall) : null;
    if (!axis) continue;
    nx += axis.nx;
    ny += axis.ny;
    n += 1;
  }
  if (!n) return { dx, dy };
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  const along = dx * nx + dy * ny;
  return { dx: nx * along, dy: ny * along };
}

export const moveTool: ToolHandler = {
  cursor: 'move',
  onPointerDown: (world, ctx) => {
    const ws = useWorkspaceStore.getState();
    if (phase === 'pick') {
      clearMoveCorrection();
      const multi = ws.selectionMulti.length ? ws.selectionMulti : ws.selection.kind !== 'none' ? [ws.selection] : [];
      if (!multi.length) return;
      moving = multi.filter(s => (s.parentId ?? ctx.roomId) === ctx.roomId &&
        ['module', 'column', 'wall', 'door', 'window'].includes(s.kind));
      if (!moving.length) return;
      phase = 'place';
      origin = world;
      cursor = world;
      activeRoomId = ctx.roomId;
      captureStartPositions(ctx.roomId);
      emit();
      return;
    }
    if (!origin) return;
    const snap = ctx.snapDetail(world, { from: origin });
    const { dx, dy } = constrainedPointerDelta(snap.point, origin);
    const module = moving.length === 1 && moving[0].kind === 'module' ? moving[0] : null;
    const start = module && startPositions.get(module.id);
    const length = Math.hypot(dx, dy);
    const mayCorrect = !copyMode && module && start && length > 0 && ws.keymap === 'sketchup';
    if (!commitMoveDelta(ctx.roomId, dx, dy)) return;
    const cabinet = module && useDesignStore.getState().state.rooms.find(room => room.id === ctx.roomId)
      ?.modules.find(item => item.id === module.id);
    if (mayCorrect && module && start && cabinet && (cabinet.x !== start.x || cabinet.y !== start.y)) {
      lastCabinetMove = {
        roomId: ctx.roomId, cabinetId: module.id, start, direction: { x: dx / length, y: dy / length },
        destination: { x: cabinet.x, y: cabinet.y },
      };
    }
    ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
  },
  onPointerMove: (world, ctx) => {
    if (phase !== 'place' || !origin) return;
    const snapDetail = ctx.snapDetail(world, { from: origin });
    const snapped = snapDetail.point;
    cursor = snapped;
    moveContext = ctx;
    const { dx, dy } = constrainedPointerDelta(snapped, origin);
    const hud = snapHudFromResult(snapDetail);
    ctx.setHud({
      length: distance(origin, { x: origin.x + dx, y: origin.y + dy }),
      angle: null,
      snap: hud.snap,
      snapBadge: hud.snapBadge,
    });
    needsDirection = false;
    emit();
  },
  renderOverlay: ctx => <MoveOverlay scale={ctx.camera.scale} />,
};

export function resetMoveTool() {
  clearMoveCorrection();
  copyMode = false;
  pendingCopy = false;
  shiftDirection = null;
  moveContext = null;
  needsDirection = false;
  phase = 'pick';
  origin = null;
  cursor = null;
  axisLock = null;
  moving = [];
  startPositions = new Map();
  openingStarts = new Map();
  wallStarts = new Map();
  activeRoomId = null;
  emit();
}

/** Arrow keys lock axis while move tool is active. */
export function moveToolAxisFromKey(code: string): 'x' | 'y' | null {
  if (code === 'ArrowRight' || code === 'ArrowLeft') return 'x';
  if (code === 'ArrowUp' || code === 'ArrowDown') return 'y';
  return null;
}

export function setMoveToolAxis(lock: 'x' | 'y' | null) {
  axisLock = lock;
  refreshMoveLength();
}

function refreshMoveLength() {
  if (origin && cursor && moveContext) {
    const { dx, dy } = constrainedPointerDelta(cursor, origin);
    moveContext.setHud({ length: Math.hypot(dx, dy), snap: axisLock ? `${axisLock.toUpperCase()} axis locked` : null, snapBadge: null });
  }
  emit();
}

export function setMoveInferenceLock(held: boolean) {
  shiftDirection = null;
  if (held && origin && cursor) {
    const { dx, dy } = constrainedPointerDelta(cursor, origin);
    const length = Math.hypot(dx, dy);
    if (length) shiftDirection = { x: dx / length, y: dy / length };
  }
  refreshMoveLength();
}

function deltaForMoveMm(mm: number): { dx: number; dy: number } | null {
  if (phase !== 'place' || !origin || needsDirection) return null;
  let { dx, dy } = cursor ? constrainedPointerDelta(cursor, origin) : { dx: mm, dy: 0 };
  if (axisLock === 'x') {
    dx = Math.sign(dx || 1) * mm;
    dy = 0;
  } else if (axisLock === 'y') {
    dx = 0;
    dy = Math.sign(dy || 1) * mm;
  } else {
    if (!dx && !dy) dx = 1;
    const len = Math.hypot(dx, dy);
    dx = (dx / len) * mm;
    dy = (dy / len) * mm;
  }
  return constrainMoveDelta(dx, dy);
}

export function applyMoveDistanceMm(mm: number) {
  const d = deltaForMoveMm(mm);
  if (!d || !origin) return false;
  cursor = { x: origin.x + d.dx, y: origin.y + d.dy };
  emit();
  return true;
}

/** VCB Enter — commit move at typed distance (mm). */
export function commitMoveDistanceMm(roomId: string, mm: number): boolean {
  if (phase !== 'place') return correctCabinetMove(roomId, mm);
  const d = deltaForMoveMm(mm);
  if (!d) return false;
  return commitMoveDelta(roomId, d.dx, d.dy);
}

/** @internal test helper — delta for typed VCB distance. */
export function moveDeltaForDistanceMm(mm: number): { dx: number; dy: number } | null {
  return deltaForMoveMm(mm);
}

export function commitMovePlanCoordinates(roomId: string, x: number, y: number, relative: boolean) {
  if (phase !== 'place' || !origin) return false;
  // Coordinates describe the picked point, which need not be the cabinet origin.
  return commitMoveDelta(roomId, relative ? x : x - origin.x, relative ? y : y - origin.y);
}

export function requireMoveDirection() {
  if (phase === "place") needsDirection = true;
}

export function moveNeedsDirection() { return needsDirection; }

export function isMoveToolPlacing(): boolean {
  return phase === 'place';
}

function MoveOverlay({ scale }: { scale: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const fn = () => tick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  const room = useDesignStore(s => s.state.rooms.find(room => room.id === activeRoomId));
  if (!origin || !cursor || phase !== 'place') return null;
  const { dx, dy } = constrainedPointerDelta(cursor, origin);
  const obstacles = room && placementRoom(room);
  const end = { x: origin.x + dx, y: origin.y + dy };
  return (
    <>
      {room?.modules.filter(mod => startPositions.has(mod.id)).map(mod => {
        const placed = placeModule({ desired: { x: mod.x + dx, y: mod.y + dy },
          width: mod.width, depth: mod.depth, orientation: mod.orientation, room: obstacles ?? room, ignoreId: copyMode ? undefined : mod.id, candidateType: mod.type });
        const x = moving.length > 1 ? mod.x + Math.round(dx) : placed.x;
        const y = moving.length > 1 ? mod.y + Math.round(dy) : placed.y;
        return <Group key={mod.id} x={x} y={y} rotation={mod.orientation ?? 0} listening={false}>
          <Rect width={mod.width} height={mod.depth} stroke="#3b82f6" strokeWidth={2 / scale} fill="#3b82f633" />
        </Group>;
      })}
      {Array.from(wallStarts, ([id, wall]) => <Line key={id} listening={false} stroke="#3b82f6" strokeWidth={20}
        points={[wall.start.x + dx, wall.start.y + dy, wall.end.x + dx, wall.end.y + dy]} />)}
      <Line
        points={[origin.x, origin.y, end.x, end.y]}
        stroke="#3b82f6"
        strokeWidth={4}
        dash={[16, 12]}
        listening={false}
      />
      <Circle x={cursor.x} y={cursor.y} radius={5 / scale} stroke="#3b82f6" strokeWidth={1.5 / scale} listening={false} />
      <Text
        x={end.x + 10 / scale}
        y={end.y - 17 / scale}
        text={(copyMode ? "Copy · " : "") + Math.round(distance(origin, end)) + " mm"}
        fontSize={12 / scale}
        fill="#1d4ed8"
        listening={false}
      />
    </>
  );
}

export function moveToolSelectionKeys(): string[] {
  return selectionIds(moving);
}
