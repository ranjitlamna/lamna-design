import type { Floor, Space } from '@lamna/types';

export interface RoomSheetDims {
  widthMm: number;
  depthMm: number;
  heightMm: number;
}

/** Axis-aligned room sheet from walls (E11). */
export function roomSheetDims(room: Space, floor?: Floor): RoomSheetDims {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const w of room.walls ?? []) {
    minX = Math.min(minX, w.start.x, w.end.x);
    minY = Math.min(minY, w.start.y, w.end.y);
    maxX = Math.max(maxX, w.start.x, w.end.x);
    maxY = Math.max(maxY, w.start.y, w.end.y);
  }
  const widthMm = Number.isFinite(minX) ? Math.max(0, maxX - minX) : 0;
  const depthMm = Number.isFinite(minY) ? Math.max(0, maxY - minY) : 0;
  const wallH = room.walls?.find((w) => w.height)?.height;
  const heightMm = floor?.height ?? wallH ?? 2700;
  return { widthMm, depthMm, heightMm };
}
