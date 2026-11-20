import type { Dimension, Door, Point2D, Wall, WindowOpening } from '@lamna/types';
import { isArcWall, wallLength, wallPointAtDistance } from './arcs.js';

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
  const len = wallLength(wall);
  if (len < 1) return [];
  const out: Array<Omit<Dimension, 'id'>> = [];
  const at = (d: number): Point2D => {
    const p = wallPointAtDistance(wall, d);
    return { x: p.x, y: p.y };
  };

  out.push({
    start: { ...wall.start },
    end: { ...wall.end },
    offset: baseOffset,
    ...(isArcWall(wall) ? { label: len.toFixed(1) } : {}),
  });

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
        start: at(s),
        end: at(e),
        offset: baseOffset - chainSpacing,
      });
    }
    for (const o of openings) {
      out.push({
        start: at(o.pos),
        end: at(o.pos + o.width),
        offset: baseOffset - chainSpacing * 2,
      });
    }
  }
  return out;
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

export type ElevationDimKind = 'overall' | 'module' | 'shelf' | 'opening' | 'hardware';
export type ElevationHardwareKind = 'hinge' | 'handle' | 'system32';

/** Elevation-space chain (X along wall, Z up from floor). `at` is the line position. */
export interface ElevationDimension {
  axis: 'x' | 'z';
  start: number;
  end: number;
  at: number;
  kind: ElevationDimKind;
}

export interface ElevationDimHardware {
  x: number;
  z: number;
  kind: ElevationHardwareKind;
}

export interface ElevationDimModule {
  x: number;
  w: number;
  z: number;
  h: number;
  shelfZs: number[];
}

export interface ElevationDimOpening {
  x: number;
  w: number;
  z: number;
  h: number;
}

/**
 * BI-INF-A3 — elevation dimension chains: overall wall, module widths/heights,
 * shelf pitches, opening widths + heads/sills. No plan-space `Dimension`s.
 */
export function defaultHardwareCentres(
  m: ElevationDimModule,
  hinge: 'left' | 'right' = 'left'
): ElevationDimHardware[] {
  const hingeX = hinge === 'left' ? m.x + 32 : m.x + m.w - 32;
  const handleX = hinge === 'left' ? m.x + m.w - 40 : m.x + 40;
  const midZ = m.z + m.h / 2;
  const out: ElevationDimHardware[] = [
    { x: hingeX, z: m.z + 100, kind: 'hinge' },
    { x: hingeX, z: midZ, kind: 'hinge' },
    { x: hingeX, z: m.z + m.h - 100, kind: 'hinge' },
    { x: handleX, z: midZ, kind: 'handle' },
    { x: m.x + 37, z: m.z + 37, kind: 'system32' },
  ];
  return out.filter((p) => p.z >= m.z && p.z <= m.z + m.h);
}

export function autoDimensionElevation(input: {
  wallLength: number;
  wallHeight: number;
  modules?: ElevationDimModule[];
  openings?: ElevationDimOpening[];
  hardware?: ElevationDimHardware[];
  baseOffset?: number;
  chainSpacing?: number;
}): ElevationDimension[] {
  const baseOffset = input.baseOffset ?? 400;
  const chainSpacing = input.chainSpacing ?? 160;
  const wallL = input.wallLength;
  const wallH = input.wallHeight;
  const modules = input.modules ?? [];
  const openings = input.openings ?? [];
  const out: ElevationDimension[] = [];
  if (wallL < 1 || wallH < 1) return out;

  out.push({ axis: 'x', start: 0, end: wallL, at: -baseOffset, kind: 'overall' });
  out.push({ axis: 'z', start: 0, end: wallH, at: -baseOffset, kind: 'overall' });

  for (const m of modules) {
    if (m.w >= 1) {
      out.push({ axis: 'x', start: m.x, end: m.x + m.w, at: -baseOffset + chainSpacing, kind: 'module' });
    }
    if (m.h >= 1) {
      out.push({ axis: 'z', start: m.z, end: m.z + m.h, at: m.x - 80, kind: 'module' });
    }
    const zs = uniqueSorted([m.z, ...m.shelfZs, m.z + m.h]);
    for (let i = 0; i < zs.length - 1; i++) {
      const a = zs[i]!;
      const b = zs[i + 1]!;
      if (b - a < 1) continue;
      out.push({ axis: 'z', start: a, end: b, at: m.x + m.w + 80, kind: 'shelf' });
    }
  }

  for (const o of openings) {
    if (o.w >= 1) {
      out.push({ axis: 'x', start: o.x, end: o.x + o.w, at: -chainSpacing, kind: 'opening' });
    }
    if (o.z >= 1) {
      out.push({ axis: 'z', start: 0, end: o.z, at: o.x - 40, kind: 'opening' });
    }
    if (o.h >= 1) {
      out.push({ axis: 'z', start: o.z, end: o.z + o.h, at: o.x - 40, kind: 'opening' });
    }
    const head = o.z + o.h;
    if (wallH - head >= 1) {
      out.push({ axis: 'z', start: head, end: wallH, at: o.x - 40, kind: 'opening' });
    }
  }

  const hardware = input.hardware ?? [];
  for (const h of hardware) {
    const host = modules.find((m) => h.x >= m.x - 1 && h.x <= m.x + m.w + 1 && h.z >= m.z - 1 && h.z <= m.z + m.h + 1);
    const x0 = host?.x ?? 0;
    const z0 = host?.z ?? 0;
    if (Math.abs(h.x - x0) >= 1) {
      out.push({ axis: 'x', start: x0, end: h.x, at: h.z, kind: 'hardware' });
    }
    if (Math.abs(h.z - z0) >= 1) {
      out.push({ axis: 'z', start: z0, end: h.z, at: h.x, kind: 'hardware' });
    }
  }

  return out;
}

function uniqueSorted(values: number[]): number[] {
  return [...new Set(values.map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
}
