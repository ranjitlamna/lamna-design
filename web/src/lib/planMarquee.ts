import type { Dimension, Module, Space } from '@lamna/types';
import { isArcWall, lCornerExtents, sampleWall } from '@lamna/parametric';

export type WorldRect = { minX: number; minY: number; maxX: number; maxY: number };

export function normalizeWorldRect(a: { x: number; y: number }, b: { x: number; y: number }): WorldRect {
  return {
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxY: Math.max(a.y, b.y),
  };
}

function pointInRect(x: number, y: number, r: WorldRect): boolean {
  return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY;
}

/** Liang–Barsky: segment AB vs axis-aligned rect (inclusive). */
export function segmentIntersectsRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: WorldRect
): boolean {
  if (pointInRect(ax, ay, r) || pointInRect(bx, by, r)) return true;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const p = [-dx, dx, -dy, dy];
  const q = [ax - r.minX, r.maxX - ax, ay - r.minY, r.maxY - ay];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return t0 <= t1;
}

function aabbOverlap(a: WorldRect, b: WorldRect): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

/** World-space corners of a rotated module footprint (Konva-style: origin top-left, rotation deg CCW). */
export function moduleFootprintAabb(mod: Module): WorldRect {
  const deg = ((mod.orientation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(deg);
  const sin = Math.sin(deg);
  const lExt = lCornerExtents(mod);
  const w = lExt?.spanX ?? mod.width;
  const d = lExt?.spanY ?? mod.depth;
  const corners = [
    { x: mod.x, y: mod.y },
    { x: mod.x + w * cos, y: mod.y + w * sin },
    { x: mod.x + w * cos - d * sin, y: mod.y + w * sin + d * cos },
    { x: mod.x - d * sin, y: mod.y + d * cos },
  ];
  let minX = corners[0].x;
  let maxX = corners[0].x;
  let minY = corners[0].y;
  let maxY = corners[0].y;
  for (const c of corners) {
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y);
    maxY = Math.max(maxY, c.y);
  }
  return { minX, maxX, minY, maxY };
}

function dimensionSegments(dim: Dimension): Array<[number, number, number, number]> {
  const dx = dim.end.x - dim.start.x;
  const dy = dim.end.y - dim.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return [];
  const nx = -dy / len;
  const ny = dx / len;
  const offset = dim.offset ?? 200;
  const sx = dim.start.x + nx * offset;
  const sy = dim.start.y + ny * offset;
  const ex = dim.end.x + nx * offset;
  const ey = dim.end.y + ny * offset;
  return [
    [dim.start.x, dim.start.y, sx, sy],
    [dim.end.x, dim.end.y, ex, ey],
    [sx, sy, ex, ey],
  ];
}

export interface MarqueePickContext {
  room: Space;
  rect: WorldRect;
  /** Skip entities on hidden CAD layers. */
  layerVisible: (layerId?: string) => boolean;
}

/**
 * Returns workspace `Selection` entries for every wall segment, module
 * footprint, and linear dimension that intersects the marquee rect
 * (inclusive), scoped to `room.id` as `parentId`.
 */
export function collectMarqueeSelections(ctx: MarqueePickContext): Array<{
  kind: 'wall' | 'module' | 'dimension';
  id: string;
  parentId: string;
}> {
  const { room, rect, layerVisible } = ctx;
  const out: Array<{ kind: 'wall' | 'module' | 'dimension'; id: string; parentId: string }> = [];
  const seen = new Set<string>();

  const push = (kind: 'wall' | 'module' | 'dimension', id: string) => {
    const key = `${kind}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, id, parentId: room.id });
  };

  for (const wall of room.walls) {
    if (wall.hidden) continue;
    if (!layerVisible(wall.layerId)) continue;
    if (isArcWall(wall)) {
      const pts = sampleWall(wall, 24);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (segmentIntersectsRect(a.x, a.y, b.x, b.y, rect)) {
          push('wall', wall.id);
          break;
        }
      }
    } else if (
      segmentIntersectsRect(wall.start.x, wall.start.y, wall.end.x, wall.end.y, rect)
    ) {
      push('wall', wall.id);
    }
  }

  for (const mod of room.modules) {
    if (mod.hidden) continue;
    if (!layerVisible(mod.layerId)) continue;
    if (aabbOverlap(moduleFootprintAabb(mod), rect)) {
      push('module', mod.id);
    }
  }

  for (const dim of room.dimensions ?? []) {
    if (dim.hidden) continue;
    if (!layerVisible(dim.layerId)) continue;
    let hit = false;
    for (const seg of dimensionSegments(dim)) {
      if (segmentIntersectsRect(seg[0], seg[1], seg[2], seg[3], rect)) {
        hit = true;
        break;
      }
    }
    if (hit) push('dimension', dim.id);
  }

  return out;
}
