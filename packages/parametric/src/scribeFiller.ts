import type { Filler, Point2D, Space, Wall } from '@lamna/types';
import type { CutlistRow } from '@lamna/types';
import type { PanelShape } from './panelShape.js';
import { closestPointOnWall, isArcWall, sampleWall } from './arcs.js';
import { extrudePlanMesh } from './customBodyMesh.js';
import { wallSolidChords } from './wallSolids.js';

function fillerAxes(f: Filler): { ux: number; uy: number; vx: number; vy: number } {
  const o = ((f.orientation ?? 0) * Math.PI) / 180;
  return {
    ux: Math.cos(o),
    uy: Math.sin(o),
    vx: -Math.sin(o),
    vy: Math.cos(o),
  };
}

/** Plan corners of a filler strip (start corner + width along orientation, depth perpendicular). */
export function fillerPlanCorners(f: Filler): Point2D[] {
  const { ux, uy, vx, vy } = fillerAxes(f);
  const p = f.position;
  return [
    { x: p.x, y: p.y },
    { x: p.x + ux * f.width, y: p.y + uy * f.width },
    { x: p.x + ux * f.width + vx * f.depth, y: p.y + uy * f.width + vy * f.depth },
    { x: p.x + vx * f.depth, y: p.y + vy * f.depth },
  ];
}

/** The rectangular filler shown in the editor, in millimetres. */
export function fillerDisplayBox(f: Filler) {
  const [start, , opposite] = fillerPlanCorners(f);
  return {
    x: (start!.x + opposite!.x) / 2,
    y: (f.bottom + f.top) / 2,
    z: (start!.y + opposite!.y) / 2,
    width: f.width,
    depth: f.depth,
    height: f.top - f.bottom,
    rotation: f.orientation ?? 0,
  };
}

/** Trim the display blank at the nearest straight wall's visible face. */
export function scribedFillerDisplayMesh(f: Filler, walls: Wall[], doors: Space['doors'] = [], windows: Space['windows'] = []) {
  if (!f.scribed || f.top <= f.bottom) return undefined;
  const visible = walls.filter(wall => !wall.hidden && wall.start && wall.end);
  const wallId = nearestWallId(f, visible);
  const wall = visible.find(candidate => candidate.id === wallId);
  if (!wall || isArcWall(wall) || (wall.partialHeight?.bottom ?? 0) > f.bottom ||
      (wall.partialHeight?.top ?? wall.height) < f.top) return undefined;
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const length = Math.hypot(dx, dy);
  if (!(length > 0 && wall.thickness > 0)) return undefined;
  const corners = fillerPlanCorners(f);
  const center = centroid(corners);
  const distance = (p: Point2D) => ((p.y - wall.start.y) * dx - (p.x - wall.start.x) * dy) / length;
  const side = Math.sign(distance(center));
  if (side === 0) return undefined;
  const distances = corners.map(p => side * distance(p) - wall.thickness / 2);
  if (Math.min(...distances) >= -0.01 || Math.max(...distances) <= 0.01) return undefined;

  const outline: Point2D[] = [];
  for (let i = 0; i < corners.length; i++) {
    const next = (i + 1) % corners.length;
    const a = corners[i]!, b = corners[next]!;
    const da = distances[i]!, db = distances[next]!;
    if (da >= 0) outline.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      outline.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  if (outline.length < 3) return undefined;
  // Require solid wall along the entire contact edge and filler height.
  // An opening, wall end or partial-height section can interrupt this face.
  const stations = outline.filter(p => Math.abs(side * distance(p) - wall.thickness / 2) < .01)
    .map(p => ((p.x - wall.start.x) * dx + (p.y - wall.start.y) * dy) / length);
  const first = Math.min(...stations), last = Math.max(...stations);
  if (stations.length < 2 || !wallSolidChords(wall, doors, windows).some(({ chord, station, span }) =>
    first >= station - .01 && last <= station + span + .01 &&
    f.bottom >= chord.bottom && f.top <= chord.bottom + chord.height)) return undefined;
  return extrudePlanMesh(outline.map(p => ({ u: p.x - center.x, v: p.y - center.y })), f.top - f.bottom, {
    width: f.width, depth: f.depth, rotation: f.orientation ?? 0,
  });
}

function centroid(pts: Point2D[]): Point2D {
  const n = pts.length || 1;
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / n,
    y: pts.reduce((s, p) => s + p.y, 0) / n,
  };
}

function toLocal(f: Filler, world: Point2D): [number, number] {
  const { ux, uy, vx, vy } = fillerAxes(f);
  const dx = world.x - f.position.x;
  const dy = world.y - f.position.y;
  return [dx * ux + dy * uy, dx * vx + dy * vy];
}

export function nearestWallId(f: Filler, walls: Wall[]): string | null {
  if (!walls.length) return null;
  const c = centroid(fillerPlanCorners(f));
  let best: { id: string; d: number } | null = null;
  for (const w of walls) {
    const hit = closestPointOnWall(w, c);
    if (!best || hit.distance < best.d) best = { id: w.id, d: hit.distance };
  }
  return best?.id ?? null;
}

/**
 * Plan contour in filler-local mm. Outer long edge follows the nearest wall
 * polyline when `scribed` (F6). Returns null when not scribed or no walls.
 */
export function scribeFillerContour(f: Filler, walls: Wall[]): PanelShape | undefined {
  if (!f.scribed || walls.length === 0) return undefined;
  const wallId = nearestWallId(f, walls);
  const wall = walls.find((w) => w.id === wallId);
  if (!wall) return undefined;
  const corners = fillerPlanCorners(f);
  const edgeMids: Point2D[] = [
    { x: (corners[0]!.x + corners[1]!.x) / 2, y: (corners[0]!.y + corners[1]!.y) / 2 },
    { x: (corners[1]!.x + corners[2]!.x) / 2, y: (corners[1]!.y + corners[2]!.y) / 2 },
    { x: (corners[2]!.x + corners[3]!.x) / 2, y: (corners[2]!.y + corners[3]!.y) / 2 },
    { x: (corners[3]!.x + corners[0]!.x) / 2, y: (corners[3]!.y + corners[0]!.y) / 2 },
  ];
  let outer = 0;
  let bestD = Infinity;
  edgeMids.forEach((m, i) => {
    const d = closestPointOnWall(wall, m).distance;
    if (d < bestD) {
      bestD = d;
      outer = i;
    }
  });
  const samples = sampleWall(wall, 16);
  const outerA = corners[outer]!;
  const outerB = corners[(outer + 1) % 4]!;
  const along = (p: Point2D) => {
    const dx = outerB.x - outerA.x;
    const dy = outerB.y - outerA.y;
    const len2 = dx * dx + dy * dy || 1;
    return ((p.x - outerA.x) * dx + (p.y - outerA.y) * dy) / len2;
  };
  const onEdge = samples
    .map((p) => ({ p, t: along(p) }))
    .filter((s) => s.t >= -0.05 && s.t <= 1.05)
    .sort((a, b) => a.t - b.t);
  const innerA = corners[(outer + 3) % 4]!;
  const innerB = corners[(outer + 2) % 4]!;
  const outlineMm: [number, number][] = [toLocal(f, innerA), toLocal(f, innerB)];
  if (onEdge.length >= 2) {
    for (const s of onEdge) outlineMm.push(toLocal(f, s.p));
  } else {
    outlineMm.push(toLocal(f, outerB), toLocal(f, outerA));
  }
  if (outlineMm.length < 3) return undefined;
  return { kind: 'contour', outlineMm };
}

export function fillerToCutlistRow(f: Filler, walls: Wall[]): CutlistRow {
  const height = Math.max(1, Math.round(f.top - f.bottom));
  const wallId = f.scribed ? nearestWallId(f, walls) : null;
  const shape = scribeFillerContour(f, walls);
  return {
    panel: `Filler ${f.id.slice(0, 8)}`.slice(0, 120),
    copies: 1,
    thick: 18,
    width: Math.max(1, Math.round(f.width)),
    length: height,
    material: (f.material || 'mdf-18').slice(0, 120),
    f: 'none',
    b: 'none',
    l: 'none',
    r: 'none',
    info: f.scribed ? `scribe:wall:${wallId ?? 'nearest'}` : 'filler',
    ...(shape ? { shape } : {}),
  };
}

export function fillersToCutlist(
  fillers: Filler[] | undefined,
  walls: Wall[]
): CutlistRow[] {
  if (!fillers?.length) return [];
  return fillers.filter((f) => !f.hidden).map((f) => fillerToCutlistRow(f, walls));
}
