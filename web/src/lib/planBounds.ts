import type { Point2D, Space } from '@lamna/types';
import { catalogFurnitureOutline } from '@lamna/parametric';
import type { CameraState } from '../components/floor-plan/hooks';

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const MIN_SPAN_MM = 500;

/** Collect axis-aligned bounds for visible plan entities in a room. */
export function boundsForRoom(room: Space): WorldBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let n = 0;

  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    n += 1;
  };

  for (const w of room.walls) {
    if (w.hidden) continue;
    grow(w.start.x, w.start.y);
    grow(w.end.x, w.end.y);
  }
  for (const m of room.modules) {
    if (m.hidden) continue;
    grow(m.x, m.y);
    grow(m.x + m.width, m.y + m.depth);
  }
  // Doors/windows are wall-anchored (wallId + position along wall) — the
  // walls loop above already covers their extents.
  for (const col of room.columns ?? []) {
    if (col.hidden) continue;
    grow(col.x, col.y);
  }
  for (const item of room.decor ?? []) {
    for (const vertex of catalogFurnitureOutline(item)) grow(vertex.x, vertex.y);
  }

  if (n === 0) return null;
  const dx = maxX - minX;
  const dy = maxY - minY;
  if (dx < MIN_SPAN_MM) {
    const c = (minX + maxX) / 2;
    minX = c - MIN_SPAN_MM / 2;
    maxX = c + MIN_SPAN_MM / 2;
  }
  if (dy < MIN_SPAN_MM) {
    const c = (minY + maxY) / 2;
    minY = c - MIN_SPAN_MM / 2;
    maxY = c + MIN_SPAN_MM / 2;
  }
  return { minX, minY, maxX, maxY };
}

/** Bounds for a single module footprint (plan mm). */
export function boundsForModule(m: { x: number; y: number; width: number; depth: number }): WorldBounds {
  return {
    minX: m.x,
    minY: m.y,
    maxX: m.x + m.width,
    maxY: m.y + m.depth,
  };
}

/** Camera scale/offset that fits `bounds` in the viewport with margin. */
export function cameraForBounds(
  bounds: WorldBounds,
  viewport: { width: number; height: number },
  margin = 0.1
): CameraState {
  const padX = (bounds.maxX - bounds.minX) * margin;
  const padY = (bounds.maxY - bounds.minY) * margin;
  const minX = bounds.minX - padX;
  const maxX = bounds.maxX + padX;
  const minY = bounds.minY - padY;
  const maxY = bounds.maxY + padY;
  const worldW = Math.max(maxX - minX, MIN_SPAN_MM);
  const worldH = Math.max(maxY - minY, MIN_SPAN_MM);
  const scale = Math.min(viewport.width / worldW, viewport.height / worldH);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    scale,
    offsetX: viewport.width / 2 - cx * scale,
    offsetY: viewport.height / 2 - cy * scale,
  };
}

export function pointInBounds(p: Point2D, b: WorldBounds): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}
