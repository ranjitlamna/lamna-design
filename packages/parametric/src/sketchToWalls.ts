import type { Space, Wall } from '@lamna/types';
import { newId } from './ids.js';

/**
 * BI-X3 — optional bridge from polylines to `Wall` stubs. Vision/LLM is server-side; this is pure.
 */
export function sketchToWallsFromPolyline2D(
  pointsMm: [number, number][],
  _roomId: string,
  opts: { closed?: boolean } = {}
): Wall[] {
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
  if (opts.closed && pointsMm.length >= 3) {
    const a = pointsMm[pointsMm.length - 1]!;
    const b = pointsMm[0]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len >= 1) {
      walls.push({
        id: newId('wall'),
        start: { x: a[0], y: a[1] },
        end: { x: b[0], y: b[1] },
        height: 2700,
        thickness: 100,
      });
    }
  }
  return walls;
}

/** Closed wall loop back to the polygon corners. A gap over 2 mm is not one room. */
export function polygonFromWalls(walls: Wall[]): [number, number][] | null {
  if (walls.length < 3) return null;
  const points: [number, number][] = [];
  for (let i = 0; i < walls.length; i += 1) {
    const wall = walls[i]!;
    const next = walls[(i + 1) % walls.length]!;
    if (Math.hypot(wall.end.x - next.start.x, wall.end.y - next.start.y) > 2) return null;
    points.push([wall.start.x, wall.start.y]);
  }
  return points;
}

/** A closed polygon becomes one room. The wall ids are new. */
export function roomFromWallPolygon(
  pointsMm: [number, number][],
  opts: { id: string; name: string },
): Space | null {
  const walls = sketchToWallsFromPolyline2D(pointsMm, opts.id, { closed: true });
  if (polygonFromWalls(walls) == null) return null;
  return { id: opts.id, name: opts.name, walls, modules: [] };
}

/** Parse vision LLM JSON blob into mm vertices (shared with Plus sketchToWallsVisionService). */
export function parseVisionWallPolylineJson(raw: string): {
  pointsMm: [number, number][];
  closed: boolean;
  confidence: number;
} | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  const jsonText =
    trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim() ||
    trimmed.match(/\{[\s\S]*\}/)?.[0] ||
    trimmed;
  try {
    const j = JSON.parse(jsonText) as {
      pointsMm?: unknown;
      closed?: boolean;
      confidence?: number;
    };
    const pts = Array.isArray(j.pointsMm) ? j.pointsMm : [];
    const pointsMm = pts
      .filter((p): p is [unknown, unknown] => Array.isArray(p) && p.length >= 2)
      .map((p) => [Number(p[0]), Number(p[1])] as [number, number])
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    return {
      pointsMm,
      closed: Boolean(j.closed),
      confidence: typeof j.confidence === 'number' ? j.confidence : 0.5,
    };
  } catch {
    return null;
  }
}

