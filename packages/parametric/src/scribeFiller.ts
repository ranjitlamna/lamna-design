import type { Filler, Point2D, Wall } from '@lamna/types';
import type { CutlistRow } from '@lamna/types';
import type { PanelShape } from './panelShape.js';
import { closestPointOnWall, sampleWall } from './arcs.js';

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
