import { useEffect, useState } from 'react';

import { Circle, Line, Rect } from 'react-konva';

import { toast } from 'sonner';

import type { DecorInstance } from '@lamna/types';

import { temporalStore, useDesignStore } from '../../../stores/design.store';

import { useWorkspaceStore } from '../../../stores/workspace.store';

import type { ToolHandler, WorldPoint } from './types';

import { distance } from './geometry';



/** Plan footprint half-extent (mm) at scale=1 — used for corner handles. */

const DECOR_HALF_MM = 400;



type ScalePhase = 'idle' | 'drag';

let phase: ScalePhase = 'idle';

let decorId: string | null = null;

let activeRoomId: string | null = null;

let fixed: WorldPoint | null = null;

let anchor: WorldPoint | null = null;

let startScale = 1;

let refLen = 1;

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



function decorPosition(d: DecorInstance): WorldPoint {

  const legacy = d as DecorInstance & { x?: number; y?: number };

  if (legacy.position) return legacy.position;

  if (legacy.x != null && legacy.y != null) return { x: legacy.x, y: legacy.y };

  return { x: 0, y: 0 };

}



function decorHalfExtent(scale: number): number {

  return DECOR_HALF_MM * scale;

}



/** Four axis-aligned bbox corners around decor center. */

export function decorBBoxCorners(center: WorldPoint, half: number): WorldPoint[] {

  return [

    { x: center.x - half, y: center.y - half },

    { x: center.x + half, y: center.y - half },

    { x: center.x + half, y: center.y + half },

    { x: center.x - half, y: center.y + half },

  ];

}



function nearestCorner(world: WorldPoint, corners: WorldPoint[]): { corner: WorldPoint; index: number } {

  let best = 0;

  let bestD = Infinity;

  corners.forEach((c, i) => {

    const d = distance(world, c);

    if (d < bestD) {

      bestD = d;

      best = i;

    }

  });

  return { corner: corners[best]!, index: best };

}



function clampScale(n: number): number {

  return Math.min(3, Math.max(0.2, n));

}



function scaleFromCursor(cursor: WorldPoint): number {

  if (!fixed || !refLen) return startScale;

  return clampScale(startScale * (distance(fixed, cursor) / refLen));

}



function applyDecorScale(roomId: string, id: string, scale: number) {

  useDesignStore.getState().updateDecor(roomId, id, { scale });

}



function commitDecorScale(roomId: string, id: string, scale: number) {

  applyDecorScale(roomId, id, startScale);

  resumeTemporal();

  applyDecorScale(roomId, id, scale);

  clearScaleState();

}



function clearScaleState() {

  phase = 'idle';

  decorId = null;

  activeRoomId = null;

  fixed = null;

  anchor = null;

  startScale = 1;

  refLen = 1;

  emit();

}



function selectedDecor(roomId: string): DecorInstance | null {

  const ws = useWorkspaceStore.getState();

  if (ws.selection.kind !== 'decor' || ws.selection.parentId !== roomId) return null;

  const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);

  return room?.decor?.find((d) => d.id === ws.selection.id) ?? null;

}



/**

 * Scale tool — decor instances only. Two-click corner scale (uniform / aspect locked).

 * Parametric modules keep fixed catalog dims.

 */

export const scaleTool: ToolHandler = {

  cursor: 'nwse-resize',

  onPointerDown: (world, ctx) => {

    const ws = useWorkspaceStore.getState();

    if (ws.selection.kind === 'module') {

      toast.message('Catalog modules use parametric width/depth — edit in Inspector', { duration: 4000 });

      return;

    }



    if (phase === 'idle') {

      const decor = selectedDecor(ctx.roomId);

      if (!decor) {

        toast.message('Select a decor item to scale', { duration: 3000 });

        return;

      }

      const center = decorPosition(decor);

      const half = decorHalfExtent(decor.scale ?? 1);

      const corners = decorBBoxCorners(center, half);

      const { corner, index } = nearestCorner(world, corners);

      anchor = corner;

      fixed = corners[(index + 2) % 4]!;

      refLen = Math.max(1, distance(fixed, anchor));

      startScale = decor.scale ?? 1;

      decorId = decor.id;

      activeRoomId = ctx.roomId;

      pauseTemporal();

      phase = 'drag';

      emit();

      return;

    }



    if (phase === 'drag' && decorId && activeRoomId) {

      commitDecorScale(activeRoomId, decorId, scaleFromCursor(world));

    }

  },

  onPointerMove: (world, ctx) => {

    if (phase === 'drag' && decorId && activeRoomId) {

      const next = scaleFromCursor(world);

      applyDecorScale(activeRoomId, decorId, next);

      ctx.setHud({

        snap: `Scale ${(next / startScale).toFixed(2)}×`,

        length: null,

        angle: null,

        snapBadge: null,

      });

      emit();

      return;

    }

    ctx.setHud({

      snap: 'Scale: click a decor corner, then click to set size',

      length: null,

      angle: null,

      snapBadge: null,

    });

  },

  renderOverlay: () => <ScaleOverlay />,

};



export function resetScaleTool() {

  if (phase === 'drag' && decorId && activeRoomId) {

    applyDecorScale(activeRoomId, decorId, startScale);

  }

  resumeTemporal();

  clearScaleState();

}



export function isScaleToolDragging(): boolean {

  return phase === 'drag';

}



function ScaleOverlay() {

  const [, tick] = useState(0);

  useEffect(() => {

    const fn = () => tick((t) => t + 1);

    listeners.add(fn);

    return () => {

      listeners.delete(fn);

    };

  }, []);



  if (phase !== 'drag' || !anchor || !fixed) return null;



  const decor =

    activeRoomId && decorId

      ? useDesignStore.getState().state.rooms.find((r) => r.id === activeRoomId)?.decor?.find((d) => d.id === decorId)

      : null;

  if (!decor) return null;



  const center = decorPosition(decor);

  const half = decorHalfExtent(decor.scale ?? 1);

  const corners = decorBBoxCorners(center, half);



  return (

    <>

      {corners.map((c, i) => (

        <Rect

          key={i}

          x={c.x - 30}

          y={c.y - 30}

          width={60}

          height={60}

          stroke={c.x === anchor!.x && c.y === anchor!.y ? '#2563eb' : '#94a3b8'}

          strokeWidth={c.x === anchor!.x && c.y === anchor!.y ? 5 : 3}

          listening={false}

        />

      ))}

      <Line points={[fixed.x, fixed.y, anchor.x, anchor.y]} stroke="#64748b" strokeWidth={3} dash={[12, 8]} listening={false} />

      <Circle x={fixed.x} y={fixed.y} radius={36} fill="#64748b" opacity={0.35} listening={false} />

    </>

  );

}


