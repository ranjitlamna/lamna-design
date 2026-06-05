import type { Wall } from '@lamna/types';
import { newId } from './ids.js';

/**
 * BI-X3 — optional bridge from polylines to `Wall` stubs. Vision/LLM is server-side; this is pure.
 */
export function sketchToWallsFromPolyline2D(pointsMm: [number, number][], _roomId: string): Wall[] {
  if (pointsMm.length < 2) return [];
  const walls: Wall[] = [];
  for (let i = 0; i < pointsMm.length - 1; i++) {
    const a = pointsMm[i]!;
    const b = pointsMm[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) continue;
    walls.push({
      id: newId('wall'),
      start: { x: a[0], y: a[1] },
      end: { x: b[0], y: b[1] },
      height: 2700,
      thickness: 100,
    });
  }
  return walls;
}
