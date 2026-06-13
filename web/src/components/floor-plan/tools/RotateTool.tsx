import { useEffect, useState } from 'react';

import { Circle, Line, Text } from 'react-konva';

import { temporalStore, useDesignStore } from '../../../stores/design.store';

import { useWorkspaceStore } from '../../../stores/workspace.store';

import type { ToolHandler, WorldPoint } from './types';

import { angleDeg, distance } from './geometry';



type RotatePhase = 'center' | 'ref' | 'sweep';

let phase: RotatePhase = 'center';

let center: WorldPoint | null = null;

let ref: WorldPoint | null = null;

let cursor: WorldPoint | null = null;

let targetModuleIds: string[] = [];

let targetRoomId: string | null = null;

let startModules = new Map<string, { x: number; y: number; orientation: number }>();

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



function rotatePoint(p: WorldPoint, pivot: WorldPoint, deltaDeg: number): WorldPoint {

  const rad = (deltaDeg * Math.PI) / 180;

  const cos = Math.cos(rad);

  const sin = Math.sin(rad);

  const dx = p.x - pivot.x;

  const dy = p.y - pivot.y;

  return { x: pivot.x + dx * cos - dy * sin, y: pivot.y + dx * sin + dy * cos };

}



function captureStartModules(roomId: string) {

  startModules = new Map();

  const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);

  if (!room) return;

  for (const id of targetModuleIds) {

    const m = room.modules.find((x) => x.id === id);

    if (m) startModules.set(id, { x: m.x, y: m.y, orientation: m.orientation ?? 0 });

  }

}



function restoreRotations() {

  if (!targetRoomId) return;

  const ds = useDesignStore.getState();

  for (const id of targetModuleIds) {

    const start = startModules.get(id);

    if (!start) continue;

    ds.updateModule(targetRoomId, id, {

      x: start.x,

      y: start.y,

      orientation: start.orientation,

    });

  }

}



function applyRotateDeltaLive(delta: number) {

  if (!center || !targetRoomId) return;

  const ds = useDesignStore.getState();

  for (const id of targetModuleIds) {

    const start = startModules.get(id);

    if (!start) continue;

    const pos = rotatePoint({ x: start.x, y: start.y }, center, delta);

    ds.updateModule(targetRoomId, id, {

      x: Math.round(pos.x),

      y: Math.round(pos.y),

      orientation: ((start.orientation + delta) % 360 + 360) % 360,

    });

  }

}



function commitRotateDelta(delta: number) {

  if (!center || !targetRoomId || !targetModuleIds.length) return;

  restoreRotations();

  resumeTemporal();

  useDesignStore.setState((s) => {

    const room = s.state.rooms.find((r) => r.id === targetRoomId);

    if (!room || !center) return;

    let changed = false;

    for (const id of targetModuleIds) {

      const start = startModules.get(id);

      if (!start) continue;

      const m = room.modules.find((x) => x.id === id);

      if (!m) continue;

      const pos = rotatePoint({ x: start.x, y: start.y }, center, delta);

      m.x = Math.round(pos.x);

      m.y = Math.round(pos.y);

      m.orientation = ((start.orientation + delta) % 360 + 360) % 360;

      changed = true;

    }

    if (changed) s.revision += 1;

  });

  clearRotateState();

}



const SNAP_ANGLES = [0, 15, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];



function snapAngle(deg: number): number {

  let best = deg;

  let bestD = Infinity;

  for (const a of SNAP_ANGLES) {

    const d = Math.abs(((deg - a + 180) % 360) - 180);

    if (d < bestD) {

      bestD = d;

      best = a;

    }

  }

  return bestD <= 7 ? best : deg;

}



function collectModuleTargets(roomId: string): string[] {

  const ws = useWorkspaceStore.getState();

  const items =

    ws.selectionMulti.length > 0

      ? ws.selectionMulti

      : ws.selection.kind === 'module'

        ? [ws.selection]

        : [];

  return items.filter((s) => s.kind === 'module' && s.parentId === roomId).map((s) => s.id);

}



export const rotateTool: ToolHandler = {

  cursor: 'crosshair',

  onPointerDown: (world, ctx) => {

    if (phase === 'center') {

      center = world;

      phase = 'ref';

      targetRoomId = ctx.roomId;

      targetModuleIds = collectModuleTargets(ctx.roomId);

      captureStartModules(ctx.roomId);

      emit();

      return;

    }

    if (phase === 'ref') {

      ref = world;

      phase = 'sweep';

      pauseTemporal();

      emit();

      return;

    }

    if (phase === 'sweep' && center && ref && targetModuleIds.length && targetRoomId) {

      const a0 = angleDeg(center, ref);

      const a1 = angleDeg(center, world);

      let delta = a1 - a0;

      if (!useWorkspaceStore.getState().infer3dAxisLock) delta = snapAngle(delta);

      commitRotateDelta(delta);

      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });

    }

  },

  onPointerMove: (world, ctx) => {

    cursor = world;

    if (phase === 'sweep' && center && ref) {

      const a0 = angleDeg(center, ref);

      const a1 = angleDeg(center, world);

      let delta = a1 - a0;

      if (!useWorkspaceStore.getState().infer3dAxisLock) delta = snapAngle(delta);

      ctx.setHud({ length: null, angle: delta, snap: null, snapBadge: null });

      applyRotateDeltaLive(delta);

    } else if (phase === 'ref' && center) {

      ctx.setHud({ length: distance(center, world), angle: angleDeg(center, world), snap: null, snapBadge: null });

    }

    emit();

  },

  renderOverlay: () => <RotateOverlay />,

};



function clearRotateState() {

  phase = 'center';

  center = null;

  ref = null;

  cursor = null;

  targetModuleIds = [];

  targetRoomId = null;

  startModules = new Map();

  emit();

}



export function resetRotateTool() {

  if (phase === 'sweep') restoreRotations();

  resumeTemporal();

  clearRotateState();

}



export function applyRotateDegrees(deg: number) {

  if (phase !== 'sweep' || !center || !ref || !targetModuleIds.length || !targetRoomId) return false;

  commitRotateDelta(deg);

  return true;

}



/** @internal test helper */

export function snapRotateAngle(deg: number): number {

  return snapAngle(deg);

}



/** @internal test helper — rotate a point around pivot. */

export function rotatePointAround(p: WorldPoint, pivot: WorldPoint, deltaDeg: number): WorldPoint {

  return rotatePoint(p, pivot, deltaDeg);

}



function RotateOverlay() {

  const [, tick] = useState(0);

  useEffect(() => {

    const fn = () => tick((t) => t + 1);

    listeners.add(fn);

    return () => {

      listeners.delete(fn);

    };

  }, []);

  if (!center) return null;

  return (

    <>

      <Circle x={center.x} y={center.y} radius={50} fill="#f59e0b" opacity={0.5} listening={false} />

      {ref && (

        <Line points={[center.x, center.y, ref.x, ref.y]} stroke="#f59e0b" strokeWidth={4} listening={false} />

      )}

      {phase === 'sweep' && ref && cursor && (

        <>

          <Line points={[center.x, center.y, cursor.x, cursor.y]} stroke="#ea580c" strokeWidth={4} dash={[12, 8]} listening={false} />

          <Text

            x={cursor.x + 40}

            y={cursor.y}

            text={`${Math.round(angleDeg(center, ref) - angleDeg(center, cursor))}°`}

            fontSize={140}

            fill="#c2410c"

            listening={false}

          />

        </>

      )}

    </>

  );

}


