import type { Point2D } from '@lamna/types';
import { pointInPolygon } from './placementWarnings.js';

export function ceilingCoveEdges(ring: Point2D[], inset: number) {
  if (ring.length < 3) return [];
  const signedArea = ring.reduce((sum,a,i) => {
    const b = ring[(i+1)%ring.length]!;
    return sum + a.x*b.y - b.x*a.y;
  }, 0);
  const sign = Math.sign(signedArea);
  const normals = ring.map((a,i) => {
    const b = ring[(i+1)%ring.length]!, dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy) || 1;
    return { x: -sign*dy/length, y: sign*dx/length };
  });
  const corners = ring.map((p,i) => {
    const a = normals[(i+ring.length-1)%ring.length]!, b = normals[i]!;
    const divisor = 1+a.x*b.x+a.y*b.y;
    const scale = divisor > 0.001 ? inset/divisor : 0;
    return { x:p.x+scale*(a.x+b.x), y:p.y+scale*(a.y+b.y) };
  });
  return corners.flatMap((start,i) => {
    const end = corners[(i+1)%corners.length]!, a = ring[i]!, b = ring[(i+1)%ring.length]!;
    if ((end.x-start.x)*(b.x-a.x)+(end.y-start.y)*(b.y-a.y) <= 0) return [];
    const x = (start.x+end.x)/2, y = (start.y+end.y)/2;
    if (inset && !pointInPolygon({x,y},ring)) return [];
    return [{x,y,length:Math.hypot(end.x-start.x,end.y-start.y), angle:Math.atan2(end.y-start.y,end.x-start.x)}];
  });
}

/** Distribute 100 mm downlights inside the actual ceiling, including concave outlines. */
export function ceilingDownlights(ring: Point2D[], count: number): Point2D[] {
  if (ring.length < 3 || !count) return [];
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, depth = Math.max(...ys) - top;
  if (width < 100 || depth < 100) return [];
  const rectangle = new Set(xs).size === 2 && new Set(ys).size === 2 &&
    ring.length === 4 && ring.every((p,i) => p.x === ring[(i+1)%4]!.x || p.y === ring[(i+1)%4]!.y);
  if (rectangle) {
    const across = Math.max(1, Math.min(Math.floor(width / 100), Math.ceil(Math.sqrt(count * width / depth)), count));
    const n = Math.min(count, across * Math.floor(depth / 100));
    const rows = Math.ceil(n / across);
    const lights: Point2D[] = [];
    for (let row = 0; row < rows; row++) {
      const cols = Math.floor(n / rows) + Number(row < n % rows);
      for (let col = 0; col < cols; col++) lights.push({
        x: left + width * (col + 0.5) / cols, y: top + depth * (row + 0.5) / rows,
      });
    }
    return lights;
  }
  const columns = Math.min(128, Math.max(1, Math.ceil(Math.sqrt(count * width / depth) * 4)));
  const rows = Math.min(128, Math.max(1, Math.ceil(Math.sqrt(count * depth / width) * 4)));
  const candidates = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const point = { x: left + (col + 0.5) * width / columns, y: top + (row + 0.5) * depth / rows };
      if (!pointInPolygon(point, ring)) continue;
      let clearance = Infinity;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i+1) % ring.length]!, dx = b.x-a.x, dy = b.y-a.y;
        const t = Math.max(0, Math.min(1, ((point.x-a.x)*dx + (point.y-a.y)*dy) / (dx*dx+dy*dy || 1)));
        clearance = Math.min(clearance, Math.hypot(point.x-a.x-t*dx, point.y-a.y-t*dy));
      }
      if (clearance >= 50) candidates.push({ point, spacing: 2 * clearance });
    }
  }
  const result: Point2D[] = [];
  while (result.length < count && candidates.length) {
    const best = candidates.reduce((a,b) => a.spacing >= b.spacing ? a : b);
    if (best.spacing < 100) break;
    result.push(best.point);
    for (const c of candidates) {
      c.spacing = Math.min(c.spacing, Math.hypot(c.point.x-best.point.x, c.point.y-best.point.y));
    }
  }
  return result;
}
