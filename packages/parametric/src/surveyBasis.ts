import type { Wall } from '@lamna/types';
import { wallSetout } from './openingSetout.js';

/** Centreline length that puts the finished inside face at `insideMm` for a symmetric wall. */
export function centrelineForInsideFace(insideMm: number, thicknessMm: number): number {
  return insideMm + thicknessMm;
}

/** Centreline length that puts the outside face at `outsideMm`. */
export function centrelineForOutsideFace(outsideMm: number, thicknessMm: number): number {
  return Math.max(50, outsideMm - thicknessMm);
}

export interface RectangleLockTargets {
  widthWallId: string;
  depthWallId: string;
  widthThickness: number;
  depthThickness: number;
  axisWidth: number;
  axisDepth: number;
  insideWidth: number;
  insideDepth: number;
}

function axisDelta(wall: Wall): { dx: number; dy: number; len: number } {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  return { dx, dy, len: Math.hypot(dx, dy) };
}

/** Axis-aligned rectangle: one wall runs in X, one in Y. Other shapes return null. */
export function rectangleLockTargets(walls: Wall[]): RectangleLockTargets | null {
  if (walls.length !== 4) return null;
  let width: Wall | null = null;
  let depth: Wall | null = null;
  let horizontal = 0;
  for (const wall of walls) {
    const { dx, dy, len } = axisDelta(wall);
    if (len < 50) continue;
    const alongX = Math.abs(dy) <= 1 && Math.abs(dx) > 1;
    const alongY = Math.abs(dx) <= 1 && Math.abs(dy) > 1;
    if (!alongX && !alongY) return null;
    if (alongX) horizontal++;
    if (alongX && (!width || len > axisDelta(width).len)) width = wall;
    if (alongY && (!depth || len > axisDelta(depth).len)) depth = wall;
  }
  if (!width || !depth || horizontal !== 2) return null;
  const x = wallSetout(width, walls), y = wallSetout(depth, walls);
  if (x.datum !== 'Inside faces' || y.datum !== 'Inside faces') return null;
  return {
    widthWallId: width.id,
    depthWallId: depth.id,
    widthThickness: width.thickness,
    depthThickness: depth.thickness,
    axisWidth: axisDelta(width).len,
    axisDepth: axisDelta(depth).len,
    insideWidth: x.end - x.start,
    insideDepth: y.end - y.start,
  };
}
