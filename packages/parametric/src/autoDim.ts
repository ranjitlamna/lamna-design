import type { Dimension, Door, Point2D, Wall, WindowOpening } from '@lamna/types';
import { closestPointOnWall, isArcWall, wallLength, wallPointAtDistance } from './arcs.js';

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
    ...doors.filter((d) => !d.hidden && d.wallId === wall.id).map((d) => ({ pos: d.position, width: d.width })),
    ...windows.filter((w) => !w.hidden && w.wallId === wall.id).map((w) => ({ pos: w.position, width: w.width })),
  ].sort((a, b) => a.pos - b.pos);

  if (openings.length > 0) {
    const stops = [0];
    for (const o of openings) {
      stops.push(o.pos);
      stops.push(o.pos + o.width);
    }
    stops.push(len);
    const sorted = [...new Set(stops.map(d => Math.max(0, Math.min(len, d))))].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i++) {
      const s = sorted[i]!;
      const e = sorted[i + 1]!;
      if (e - s < 1) continue;
      out.push({
        start: at(s),
        end: at(e),
        offset: baseOffset - chainSpacing,
        ...(isArcWall(wall) ? { label: (e - s).toFixed(1) } : {}),
      });
    }
    for (const o of openings) {
      out.push({
        start: at(o.pos),
        end: at(o.pos + o.width),
        offset: baseOffset - chainSpacing * 2,
        ...(isArcWall(wall) ? { label: (Math.min(len, o.pos + o.width) - Math.min(len, o.pos)).toFixed(1) } : {}),
      });
    }
  }
  return out.map(dim => ({ ...dim, autoWallId: wall.id }));
}

function dimensionKey(dim: Omit<Dimension, 'id'>): string {
  // Interpolating an opening along a wall can add a fraction of a micron.
  // Use the same precision for persisted marks and calculated chain members.
  const micron = (mm: number) => Math.round(mm * 1000);
  return JSON.stringify([micron(dim.start.x), micron(dim.start.y), micron(dim.end.x), micron(dim.end.y), dim.offset, dim.label]);
}

/** Older drawings stored the same shape for automatic chains and survey marks. */
export function identifyLegacyDimensions(dims: Dimension[], generated: Array<Omit<Dimension, 'id'>>): Dimension[] {
  if (!dims.some(d => !d.tape && !d.autoWallId)) return dims;
  const existing = new Set(dims.map(dimensionKey));
  const overallSeen = new Set<string>();
  const measuredWalls = new Set<string>();
  const owners = new Map<string, string[]>();
  for (const dim of generated) {
    const wallId = dim.autoWallId;
    if (!wallId) continue;
    const key = dimensionKey(dim);
    // The first generated member is the overall length. A lone partial site
    // measurement is insufficient evidence that the user generated a chain.
    if (!overallSeen.has(wallId)) {
      overallSeen.add(wallId);
      if (existing.has(key)) measuredWalls.add(wallId);
    }
    if (measuredWalls.has(wallId)) owners.set(key, [...owners.get(key) ?? [], wallId]);
  }
  // Keep annotations, styling and duplicate marks even when their geometry coincides.
  for (const dim of dims) {
    const matches = owners.get(dimensionKey(dim));
    const index = dim.autoWallId && matches?.indexOf(dim.autoWallId);
    if (typeof index === 'number' && index >= 0) matches!.splice(index, 1);
  }
  return dims.map(dim => {
    if (dim.tape || dim.autoWallId) return dim;
    const key = dimensionKey(dim);
    const owner = !dim.layerId && !dim.locked && !dim.hidden && owners.get(key)?.shift();
    if (!owner) return { ...dim, tape: {} };
    return { ...dim, autoWallId: owner };
  });
}

/** Reapplying the command keeps survey rows and the identities of unchanged chain members. */
export function replaceGeneratedDimensions(current: Dimension[], next: Dimension[]): Dimension[] {
  const previous = identifyLegacyDimensions(current, next);
  const byWall = new Map<string, Map<string, Dimension>>();
  for (const dim of previous) {
    if (!dim.autoWallId) continue;
    const group = byWall.get(dim.autoWallId) ?? new Map<string, Dimension>();
    group.set(dimensionKey(dim), dim);
    byWall.set(dim.autoWallId, group);
  }
  return [...previous.filter(dim => !dim.autoWallId), ...next.map(dim =>
    (dim.autoWallId && byWall.get(dim.autoWallId)?.get(dimensionKey(dim))) || dim)];
}

/**
 * WS-P2-16 — convenience wrapper that runs {@link autoDimensionWall} for
 * every wall in a room and returns one merged dimension list. The caller
 * is responsible for assigning ids and setting the room's `dimensions` array
 * (usually a full replace when re-running auto-dim). Doors and windows can be
 * passed once for the whole room — they're already filtered per-wall via `wallId`.
 */
function distanceAlong(wall: Wall, point: Point2D): number {
  return closestPointOnWall(wall, point).offsetAlong;
}

function onSegment(wall: Wall, point: Point2D, tol = 1): boolean {
  const len = wallLength(wall);
  const t = distanceAlong(wall, point);
  if (t < -tol || t > len + tol) return false;
  const at = wallPointAtDistance(wall, Math.max(0, Math.min(len, t)));
  return Math.hypot(at.x - point.x, at.y - point.y) <= tol;
}

/**
 * Stored plan dimensions are point pairs. After a wall length change, pairs
 * that lay on that wall are rebuilt from the new geometry. A point that was
 * the old end becomes the new end, so a 2204 mm jamb on a 5000 mm wall
 * becomes about 1404 mm when the wall is 4200 mm.
 */
export function refreshDimensionsAfterWallEdit(
  dims: Dimension[],
  before: Wall[],
  after: Wall[],
  openingStations?: ReadonlyMap<string, Array<{ from: number; to: number }>>,
): Dimension[] {
  const nextById = new Map(after.map((wall) => [wall.id, wall]));
  return dims.map((dim) => {
    if (dim.tape) {
      const resolve = (key: 'start' | 'end') => {
        const ref = dim.tape?.[key];
        return (ref && nextById.get(ref.wallId)?.[ref.endpoint]) ?? dim[key];
      };
      const start = resolve('start');
      const end = resolve('end');
      if (start.x === dim.start.x && start.y === dim.start.y && end.x === dim.end.x && end.y === dim.end.y) return dim;
      return { ...dim, start: { ...start }, end: { ...end } };
    }
    const host = dim.autoWallId ? before.find(wall => wall.id === dim.autoWallId)
      : before.find((wall) => onSegment(wall, dim.start) && onSegment(wall, dim.end));
    if (!host) return dim;
    const next = nextById.get(host.id);
    if (!next) return dim;
    const oldLen = wallLength(host);
    const newLen = wallLength(next);
    const mapT = (t: number) => {
      if (Math.abs(t - oldLen) <= 1) return newLen;
      if (Math.abs(t) < 0.01) return 0;
      const jamb = openingStations?.get(host.id)?.find(p => Math.abs(p.from - t) < 0.1);
      return jamb?.to ?? Math.max(0, Math.min(newLen, t));
    };
    const start = wallPointAtDistance(next, mapT(distanceAlong(host, dim.start)));
    const end = wallPointAtDistance(next, mapT(distanceAlong(host, dim.end)));
    const numeric = dim.label != null && dim.label.trim() !== '' ? Number(dim.label) : NaN;
    const arcMeasurement = isArcWall(next) && Number.isFinite(numeric);
    const dropLabel = Number.isFinite(numeric) && Math.abs(numeric - oldLen) <= 1;
    const { label: _label, ...rest } = dim;
    return {
      ...rest,
      start: { x: start.x, y: start.y },
      end: { x: end.x, y: end.y },
      ...(arcMeasurement ? { label: Math.abs(mapT(distanceAlong(host, dim.end)) - mapT(distanceAlong(host, dim.start))).toFixed(1) } :
        dropLabel || dim.label == null ? {} : { label: dim.label }),
    };
  });
}

/**
 * Rebuild the measured chain on one wall from the current openings.
 * A dimension with a non-numeric label is a designer note and stays put.
 */
export function rebuildMeasuredWallDimensions(
  dims: Dimension[],
  wall: Wall,
  doors: Door[] = [],
  windows: WindowOpening[] = [],
): Dimension[] {
  const onWall: Dimension[] = [];
  const rest: Dimension[] = [];
  for (const dim of dims) {
    if (dim.autoWallId === wall.id) onWall.push(dim);
    else rest.push(dim);
  }
  const manual = onWall.filter((dim) => {
    const label = dim.label?.trim() ?? '';
    return label !== '' && !Number.isFinite(Number(label));
  });
  const measured = onWall.filter((dim) => !manual.includes(dim));
  if (!measured.length) return dims;
  const rebuilt = autoDimensionWall(wall, doors, windows).map((dim, index) => ({
    ...dim,
    id: measured[index]?.id ?? `dim-${wall.id}-${index}`,
  }));
  return [...rest, ...rebuilt, ...manual];
}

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
