import type { Point2D } from '@lamna/types';

/** Occupied distances along a finite plan cut. Half-open crossings count vertices once. */
export function cutIntervals(start: Point2D, end: Point2D, polygon: Point2D[]): [number, number][] {
  const len = Math.hypot(end.x - start.x, end.y - start.y);
  if (!len || polygon.length < 3) return [];
  const ux = (end.x - start.x) / len, uy = (end.y - start.y) / len;
  const points = polygon.map(p => ({
    s: (p.x - start.x) * ux + (p.y - start.y) * uy,
    n: (p.y - start.y) * ux - (p.x - start.x) * uy,
  }));
  const crossings: number[] = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    if ((a.n > 0) !== (b.n > 0)) crossings.push(a.s + (b.s - a.s) * a.n / (a.n - b.n));
  });
  crossings.sort((a, b) => a - b);
  const pieces: [number, number][] = [];
  for (let i = 1; i < crossings.length; i += 2) {
    const lo = Math.max(0, crossings[i - 1]!), hi = Math.min(len, crossings[i]!);
    if (hi - lo > 0.01) pieces.push([lo, hi]);
  }
  return pieces;
}
