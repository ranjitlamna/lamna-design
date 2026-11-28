import { useEffect, useState } from 'react';
import { Circle, Line, Text } from 'react-konva';
import { temporalStore, useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore, type Selection } from '../../../stores/workspace.store';
import { openingPlacementError, solveCassowary } from '@lamna/parametric';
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
let temporalPaused = false;

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

function pauseTemporal() {
  if (!temporalPaused) {
    temporalStore.getState().pause();
    temporalPaused = true;
  }
}

function resumeTemporal() {
  if (temporalPaused) {
    temporalStore.getState().resume();
    temporalPaused = false;
  }
}

function restoreCapturedPositions() {
  if (!activeRoomId) return;
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find((r) => r.id === activeRoomId);
  if (!room) return;
  for (const sel of moving) {
    if (sel.kind === 'module') {
      const start = startPositions.get(sel.id);
      if (!start) continue;
      ds.updateModule(activeRoomId, sel.id, {
        x: start.x,
        y: start.y,
        ...(start.orientation != null ? { orientation: start.orientation } : {}),
      });
    } else if (sel.kind === 'wall') {
      const seg = wallStarts.get(sel.id);
      if (!seg) continue;
      ds.updateWall(activeRoomId, sel.id, {
        start: { x: seg.start.x, y: seg.start.y },
        end: { x: seg.end.x, y: seg.end.y },
      });
    } else if (sel.kind === 'column') {
      const start = startPositions.get(sel.id);
      if (!start) continue;
      ds.updateColumn(activeRoomId, sel.id, { x: start.x, y: start.y });
    } else if (sel.kind === 'door') {
      const start = openingStarts.get(sel.id);
      if (!start) continue;
      ds.updateDoor(activeRoomId, sel.id, { position: start.position });
    } else if (sel.kind === 'window') {
      const start = openingStarts.get(sel.id);
      if (!start) continue;
      ds.updateWindow(activeRoomId, sel.id, { position: start.position });
    }
  }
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

function applyDelta(roomId: string, dx: number, dy: number) {
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find((r) => r.id === roomId);
  if (!room) return;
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
        room,
        ignoreId: m.id,
        candidateType: m.type,
      });
      ds.updateModule(roomId, m.id, {
        x: placed.x,
        y: placed.y,
        ...placementWarningsField(placed),
      });
    } else if (sel.kind === 'wall') {
      const seg = wallStarts.get(sel.id);
      if (!seg) continue;
      ds.updateWall(roomId, sel.id, {
        start: { x: seg.start.x + dx, y: seg.start.y + dy },
        end: { x: seg.end.x + dx, y: seg.end.y + dy },
      });
    } else if (sel.kind === 'column') {
      const start = startPositions.get(sel.id);
      if (!start) continue;
      ds.updateColumn(roomId, sel.id, { x: start.x + dx, y: start.y + dy });
    } else if (sel.kind === 'door') {
      const start = openingStarts.get(sel.id);
      if (!start) continue;
      const wall = room.walls.find((w) => w.id === start.wallId);
      const door = room.doors?.find((d) => d.id === sel.id);
      if (!wall || !door) continue;
      ds.updateDoor(roomId, sel.id, {
        position: slideOpeningPosition(wall, door.width, start.position, dx, dy),
      });
    } else if (sel.kind === 'window') {
      const start = openingStarts.get(sel.id);
      if (!start) continue;
      const wall = room.walls.find((w) => w.id === start.wallId);
      const win = room.windows?.find((w) => w.id === sel.id);
      if (!wall || !win) continue;
      ds.updateWindow(roomId, sel.id, {
        position: slideOpeningPosition(wall, win.width, start.position, dx, dy),
      });
    }
  }
}

/** One zundo step for all entities in the current move. */
function applyDeltaAtomic(roomId: string, dx: number, dy: number) {
  useDesignStore.setState((s) => {
    const room = s.state.rooms.find((r) => r.id === roomId);
    if (!room) return;
    let changed = false;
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
          room,
          ignoreId: m.id,
          candidateType: m.type,
        });
        m.x = placed.x;
        m.y = placed.y;
        changed = true;
      } else if (sel.kind === 'wall') {
        const seg = wallStarts.get(sel.id);
        if (!seg) continue;
        const w = room.walls.find((x) => x.id === sel.id);
        if (!w) continue;
        w.start = { x: seg.start.x + dx, y: seg.start.y + dy };
        w.end = { x: seg.end.x + dx, y: seg.end.y + dy };
        changed = true;
      } else if (sel.kind === 'column') {
        const start = startPositions.get(sel.id);
        if (!start) continue;
        const col = room.columns?.find((x) => x.id === sel.id);
        if (!col) continue;
        col.x = start.x + dx;
        col.y = start.y + dy;
        changed = true;
      } else if (sel.kind === 'door') {
        const start = openingStarts.get(sel.id);
        if (!start) continue;
        const wall = room.walls.find((w) => w.id === start.wallId);
        const door = room.doors?.find((d) => d.id === sel.id);
        if (!wall || !door) continue;
        door.position = slideOpeningPosition(wall, door.width, start.position, dx, dy);
        changed = true;
      } else if (sel.kind === 'window') {
        const start = openingStarts.get(sel.id);
        if (!start) continue;
        const wall = room.walls.find((w) => w.id === start.wallId);
        const win = room.windows?.find((w) => w.id === sel.id);
        if (!wall || !win) continue;
        win.position = slideOpeningPosition(wall, win.width, start.position, dx, dy);
        changed = true;
      }
    }
    if (changed && room.constraints?.length && moving.some((sel) => sel.kind === 'wall')) {
      room.walls = solveCassowary(room.walls, room.constraints).walls;
    }
    if (changed) s.revision += 1;
  });
}

function commitMoveDelta(roomId: string, dx: number, dy: number) {
  // Validate the final arrangement of the whole selection, including stacked openings.
  if (openingStarts.size) applyDelta(roomId, dx, dy);
  const room = useDesignStore.getState().state.rooms.find(r => r.id === roomId);
  let error: string | undefined;
  if (room) {
    for (const sel of moving) {
      if (sel.kind !== 'door' && sel.kind !== 'window') continue;
      const opening = (sel.kind === 'door' ? room.doors : room.windows)?.find(o => o.id === sel.id);
      if (opening) error = openingPlacementError(room, opening, sel.kind);
      if (error) break;
    }
  }
  restoreCapturedPositions();
  resumeTemporal();
  if (error) toast.error(error);
  else applyDeltaAtomic(roomId, dx, dy);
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
    const ds = useDesignStore.getState();
    if (phase === 'pick') {
      const multi = ws.selectionMulti.length ? ws.selectionMulti : ws.selection.kind !== 'none' ? [ws.selection] : [];
      if (!multi.length) return;
      moving = multi.filter((s) => ['module', 'column', 'wall', 'door', 'window'].includes(s.kind));
      if (!moving.length) return;
      phase = 'place';
      origin = world;
      cursor = world;
      activeRoomId = ctx.roomId;
      captureStartPositions(ctx.roomId);
      pauseTemporal();
      emit();
      return;
    }
    if (!origin) return;
    let dx = world.x - origin.x;
    let dy = world.y - origin.y;
    if (axisLock === 'x') dy = 0;
    if (axisLock === 'y') dx = 0;
    ({ dx, dy } = constrainMoveDelta(dx, dy));
    commitMoveDelta(ctx.roomId, dx, dy);
    ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
  },
  onPointerMove: (world, ctx) => {
    if (phase !== 'place' || !origin) return;
    const snapDetail = ctx.snapDetail(world, { from: origin });
    const snapped = snapDetail.point;
    cursor = snapped;
    let dx = snapped.x - origin.x;
    let dy = snapped.y - origin.y;
    if (axisLock === 'x') dy = 0;
    if (axisLock === 'y') dx = 0;
    ({ dx, dy } = constrainMoveDelta(dx, dy));
    const hud = snapHudFromResult(snapDetail);
    ctx.setHud({
      length: distance(origin, { x: origin.x + dx, y: origin.y + dy }),
      angle: null,
      snap: hud.snap,
      snapBadge: hud.snapBadge,
    });
    applyDelta(ctx.roomId, dx, dy);
    emit();
  },
  renderOverlay: () => <MoveOverlay />,
};

export function resetMoveTool() {
  if (phase === 'place') restoreCapturedPositions();
  resumeTemporal();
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
  emit();
}

function deltaForMoveMm(mm: number): { dx: number; dy: number } | null {
  if (phase !== 'place' || !origin) return null;
  let dx = cursor ? cursor.x - origin.x : mm;
  let dy = cursor ? cursor.y - origin.y : 0;
  if (axisLock === 'x') {
    dx = Math.sign(dx || 1) * mm;
    dy = 0;
  } else if (axisLock === 'y') {
    dx = 0;
    dy = Math.sign(dy || 1) * mm;
  } else {
    const len = Math.hypot(dx, dy) || 1;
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
  const d = deltaForMoveMm(mm);
  if (!d) return false;
  commitMoveDelta(roomId, d.dx, d.dy);
  return true;
}

/** @internal test helper — delta for typed VCB distance. */
export function moveDeltaForDistanceMm(mm: number): { dx: number; dy: number } | null {
  return deltaForMoveMm(mm);
}

export function isMoveToolPlacing(): boolean {
  return phase === 'place';
}

function MoveOverlay() {
  const [, tick] = useState(0);
  useEffect(() => {
    const fn = () => tick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!origin || !cursor || phase !== 'place') return null;
  return (
    <>
      <Line
        points={[origin.x, origin.y, cursor.x, cursor.y]}
        stroke="#3b82f6"
        strokeWidth={4}
        dash={[16, 12]}
        listening={false}
      />
      <Circle x={cursor.x} y={cursor.y} radius={40} stroke="#3b82f6" strokeWidth={3} listening={false} />
      <Text
        x={cursor.x + 60}
        y={cursor.y - 20}
        text={`${Math.round(distance(origin, cursor))} mm`}
        fontSize={140}
        fill="#1d4ed8"
        listening={false}
      />
    </>
  );
}

export function moveToolSelectionKeys(): string[] {
  return selectionIds(moving);
}
