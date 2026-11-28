import type { Door, Space, Wall, WindowOpening } from '@lamna/types';
import { modulePlanCorners } from './planDrawScale.js';
import { isArcWall, wallLength, wallPointAtDistance } from './arcs.js';

/** A solid wall chord, measured in plan millimetres with heights above finished floor. */
export function wallChord(wall: Wall, start: number, length: number, bottom: number, height: number) {
  const a = wallPointAtDistance(wall, start);
  const b = wallPointAtDistance(wall, start + length);
  return { wallId: wall.id, x: a.x, z: a.y, length: Math.hypot(b.x - a.x, b.y - a.y),
    angleDeg: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI,
    thickness: wall.thickness, bottom, height };
}

export function wallChordPlanCorners(part: ReturnType<typeof wallChord>) {
  const a = part.angleDeg * Math.PI / 180, half = part.thickness / 2;
  return modulePlanCorners({ x: part.x + Math.sin(a) * half, y: part.z - Math.cos(a) * half,
    width: part.length, depth: part.thickness, orientation: part.angleDeg });
}

export function openingFrameDimensions(o: Door | WindowOpening, wall: Wall | undefined, window: boolean) {
  return {
    frame: o.frameThickness ?? (window ? 50 : 60),
    depth: o.jambDepth ?? (wall ? wall.thickness * 1.05 : null),
    header: o.headerHeight ?? 80,
  };
}

export function windowLevelsAndProjection(w: WindowOpening) {
  return { sill: w.sillHeight ?? 900, projection: w.sillProjection ?? 40 };
}

/** Jambs, heads and sills use the same plan stations as their openings. */
export function openingTrim(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  const parts: Array<{ key: string; x: number; z: number; y: number; width: number; depth: number; height: number; rotation: number; color: string }> = [];
  if (wall.hidden) return parts;
  const holes = [...doors.map(o => ({ o, sill: 0, projection: 0, window: false })),
    ...windows.map(o => ({ o, ...windowLevelsAndProjection(o), window: true }))];
  for (const { o, sill, projection, window } of holes) {
    if (o.wallId !== wall.id || o.hidden) continue;
    const a = wallPointAtDistance(wall, o.position), b = wallPointAtDistance(wall, o.position + o.width);
    const span = Math.hypot(b.x-a.x, b.y-a.y);
    if (!span) continue;
    const rotation = Math.atan2(b.y-a.y, b.x-a.x)*180/Math.PI;
    const { frame: t, depth, header } = openingFrameDimensions(o, wall, window);
    if (depth === null) continue;
    const push = (name: string, cx: number, cz: number, y: number, width: number, height: number, d: number, color: string) => {
      if (Math.min(width,height,d)>0) parts.push({ key: o.id+'-'+name, x: cx-width/2, z: cz-d/2, y, width, height, depth: d, rotation, color });
    };
    const cx = (a.x+b.x)/2, cz = (a.y+b.y)/2;
    push('left', a.x, a.y, sill+o.height/2, t, o.height, depth, '#fafaf9');
    push('right', b.x, b.y, sill+o.height/2, t, o.height, depth, '#fafaf9');
    push('head', cx, cz, sill+o.height+header/2, span+2*t, header, depth, '#e7e5e4');
    if (window) push('sill',cx,cz,sill-30,span+2*t,60,depth+2*projection,'#d6d3d1');
  }
  return parts;
}

export function wallSolidSpans(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  const spans: Array<{start: number; end: number; bottom: number; top: number}> = [];
  const length = wallLength(wall);
  if (wall.hidden || length <= 0) return spans;
  const floor = wall.partialHeight?.bottom ?? 0;
  const ceiling = wall.partialHeight?.top ?? wall.height;
  const holes = [...doors.filter(d => !d.hidden && d.wallId === wall.id).map(d => ({ ...d, sill: 0 })),
    ...windows.filter(w => !w.hidden && w.wallId === wall.id).map(w => ({ ...w, sill: w.sillHeight ?? 900 }))];
  const edges = new Set([0, length]);
  for (const hole of holes) {
    edges.add(Math.min(length, Math.max(0, hole.position)));
    edges.add(Math.min(length, Math.max(0, hole.position + hole.width)));
  }
  const stops = [...edges].sort((a, b) => a - b);
  for (let i = 1; i < stops.length; i++) {
    const start = stops[i - 1]!, end = stops[i]!;
    const here = holes.filter(h => h.position < end && h.position + h.width > start)
      .sort((a, b) => a.sill - b.sill);
    const emit = (bottom: number, top: number) => {
      if (top > bottom) spans.push({ start, end, bottom, top });
    };
    let cursor = floor;
    for (const hole of here) {
      emit(cursor, Math.min(ceiling, hole.sill));
      cursor = Math.max(cursor, hole.sill + hole.height);
    }
    emit(cursor, ceiling);
  }
  return spans;
}

export function wallSolids(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  return wallSolidSpans(wall, doors, windows).flatMap(({ start, end, bottom, top }) => {
    const count = isArcWall(wall) ? Math.ceil((end - start) / 400) : 1;
    const step = (end - start) / count;
    return Array.from({ length: count }, (_, j) => wallChord(wall, start + j * step, step, bottom, top - bottom));
  });
}
