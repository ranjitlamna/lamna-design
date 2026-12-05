import { useEffect, useState } from 'react';
import { Line, Circle } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';

let polygon: WorldPoint[] = [];
let cursor: WorldPoint | null = null;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

export function tileFloorPolygon(roomId: string, points: WorldPoint[]) {
  useDesignStore.getState().addFloorTiling(roomId, {
    id: newId('tile'), polygon: points.slice(), origin: { ...points[0]! },
    tileWidth: 600, tileHeight: 600, grout: 3, color: '#cccccc',
  });
}

/**
 * Polygon-based floor tiling. Click each corner; double-click (or click on
 * the first vertex within 100mm) to commit. ESC cancels.
 */
export const tileTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    if (polygon.length >= 3 && Math.hypot(world.x - polygon[0].x, world.y - polygon[0].y) < 200) {
      tileFloorPolygon(ctx.roomId, polygon);
      polygon = [];
      cursor = null;
      emit();
      return;
    }
    polygon.push(world);
    emit();
  },
  onPointerMove: (world, ctx) => {
    cursor = world;
    ctx.setHud({ length: null, angle: null, snap: polygon.length > 0 ? `${polygon.length} pts` : null });
    emit();
  },
  renderOverlay: () => <TileOverlay />,
};

export function resetTileTool() {
  polygon = [];
  cursor = null;
  emit();
}

function TileOverlay() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (polygon.length === 0) return null;
  const points: number[] = [];
  polygon.forEach((p) => points.push(p.x, p.y));
  if (cursor) points.push(cursor.x, cursor.y);
  return (
    <>
      <Line
        points={points}
        stroke="#0ea5e9"
        strokeWidth={5}
        dash={[20, 12]}
        listening={false}
        closed={polygon.length >= 3}
        fill={polygon.length >= 3 ? 'rgba(14,165,233,0.18)' : undefined}
      />
      {polygon.map((p, i) => (
        <Circle key={i} x={p.x} y={p.y} radius={i === 0 ? 30 : 18} fill="#0ea5e9" listening={false} />
      ))}
    </>
  );
}
