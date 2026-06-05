import type { Module, Space, Wall } from '@lamna/types';
import { placeModule } from './modulePlacement';
import { roomPolygon } from './geometry';

function polygonCentroid(pts: { x: number; y: number }[]): { x: number; y: number } {
  if (pts.length === 0) return { x: 0, y: 0 };
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const p = pts[i];
    const q = pts[j];
    const cross = p.x * q.y - q.x * p.y;
    a += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-6) return { x: pts[0].x, y: pts[0].y };
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

function longestWall(room: Space): Wall | null {
  let best: Wall | null = null;
  let bestLen = 0;
  for (const w of room.walls) {
    if (w.hidden) continue;
    const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
    if (len > bestLen) {
      bestLen = len;
      best = w;
    }
  }
  return best;
}

export interface DecorAutoplaceOpts {
  width?: number;
  depth?: number;
  height?: number;
  count?: number;
}

/**
 * T-B3 (beta) — shallow `open` bays along the longest wall using `placeModule`
 * (wall snap + neighbour slide). Caller assigns stable `id`s (`newId('mod')`).
 */
export function buildDecorRowAlongLongestWall(
  room: Space,
  opts: DecorAutoplaceOpts = {}
): Omit<Module, 'id'>[] {
  const width = opts.width ?? 420;
  const depth = opts.depth ?? 320;
  const height = opts.height ?? 1650;
  const count = Math.min(Math.max(opts.count ?? 3, 1), 8);

  const wall = longestWall(room);
  if (!wall) return [];

  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const L = Math.hypot(dx, dy);
  if (L < 800) return [];

  const tx = dx / L;
  const ty = dy / L;
  const nx = -ty;
  const ny = tx;
  const poly = roomPolygon(room);
  const c = polygonCentroid(poly);
  const mx = (wall.start.x + wall.end.x) / 2;
  const my = (wall.start.y + wall.end.y) / 2;
  let inx = nx;
  let iny = ny;
  if ((c.x - mx) * nx + (c.y - my) * ny < 0) {
    inx = -nx;
    iny = -ny;
  }

  const margin = Math.max(width * 0.6, 400);
  const usable = Math.max(L - 2 * margin, width);
  if (usable < width) return [];
  const step = usable / (count + 1);

  const out: Omit<Module, 'id'>[] = [];
  for (let i = 1; i <= count; i++) {
    const along = margin + step * i;
    const baseX = wall.start.x + tx * along;
    const baseY = wall.start.y + ty * along;
    const placed = placeModule({
      desired: { x: baseX + inx * 280, y: baseY + iny * 280 },
      width,
      depth,
      orientation: 0,
      room,
      gapMm: 50,
      autoRotateNearWall: true,
      wallSnapMm: 6000,
    });
    out.push({
      type: 'open',
      x: placed.x,
      y: placed.y,
      width,
      height,
      depth,
      thick: 18,
      shelves: 2,
      drawers: 0,
      material: 'mdf-18',
      orientation: placed.suggestedOrientation ?? 0,
    });
  }
  return out;
}
