import type { Dimension, Door, Point2D, Wall, WindowOpening } from '@lamna/types';

/**
 * Generate dimension chains for a wall and any openings on it. Three chains:
 *
 * 1. **Overall** — start to end of the wall, offset furthest from wall.
 * 2. **Openings** — start → opening edges → end, offset closer to wall.
 * 3. **Per-opening** — width annotation on each opening, closest offset.
 *
 * The dimensions are emitted in the **plan** coordinate system. The caller
 * is responsible for assigning ids and assigning the room's `dimensions`
 * array (typically replacing existing linear dimensions when re-running auto-dim).
 */
export function autoDimensionWall(
  wall: Wall,
  doors: Door[] = [],
  windows: WindowOpening[] = [],
  opts: { baseOffset?: number; chainSpacing?: number } = {}
): Array<Omit<Dimension, 'id'>> {
  const baseOffset = opts.baseOffset ?? 600;
  const chainSpacing = opts.chainSpacing ?? 400;
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return [];
  const ux = dx / len;
  const uy = dy / len;
  const out: Array<Omit<Dimension, 'id'>> = [];

  out.push({ start: { ...wall.start }, end: { ...wall.end }, offset: baseOffset });

  const openings = [
    ...doors.filter((d) => d.wallId === wall.id).map((d) => ({ pos: d.position, width: d.width })),
    ...windows.filter((w) => w.wallId === wall.id).map((w) => ({ pos: w.position, width: w.width })),
  ].sort((a, b) => a.pos - b.pos);

  if (openings.length > 0) {
    const stops = [0];
    for (const o of openings) {
      stops.push(o.pos);
      stops.push(o.pos + o.width);
    }
    stops.push(len);
    for (let i = 0; i < stops.length - 1; i++) {
      const s = stops[i]!;
      const e = stops[i + 1]!;
      if (e - s < 1) continue;
      out.push({
        start: along(wall.start, ux, uy, s),
        end: along(wall.start, ux, uy, e),
        offset: baseOffset - chainSpacing,
      });
    }
    for (const o of openings) {
      out.push({
        start: along(wall.start, ux, uy, o.pos),
        end: along(wall.start, ux, uy, o.pos + o.width),
        offset: baseOffset - chainSpacing * 2,
      });
    }
  }
  return out;
}

function along(origin: Point2D, ux: number, uy: number, t: number): Point2D {
  return { x: origin.x + ux * t, y: origin.y + uy * t };
}

/**
 * WS-P2-16 — convenience wrapper that runs {@link autoDimensionWall} for
 * every wall in a room and returns one merged dimension list. The caller
 * is responsible for assigning ids and setting the room's `dimensions` array
 * (usually a full replace when re-running auto-dim). Doors and windows can be
 * passed once for the whole room — they're already filtered per-wall via `wallId`.
 */
export function autoDimensionRoom(
  walls: Wall[],
  doors: Door[] = [],
  windows: WindowOpening[] = [],
  opts: { baseOffset?: number; chainSpacing?: number } = {}
): Array<Omit<Dimension, 'id'>> {
  const out: Array<Omit<Dimension, 'id'>> = [];
  for (const w of walls) out.push(...autoDimensionWall(w, doors, windows, opts));
  return out;
}
