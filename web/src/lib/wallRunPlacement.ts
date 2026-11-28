import type { Module, Space } from '@lamna/types';
import { computeRunPlacement, modulePlanCorners } from '@lamna/parametric';
import { planElevationBand } from './planElevationBand';
import { placeModule, type PlacementOpts } from './modulePlacement';
import { roomPolygon } from './geometry';

const EPS = 0.5;
const MIN_OBLIQUE_SPAN_MM = 1200;
const MIN_OBLIQUE_LEG_MM = 900;

export type WallEdge =
  | { axis: 'h'; y: number; xLo: number; xHi: number; side: 'top' | 'bottom'; thickness: number }
  | { axis: 'v'; x: number; yLo: number; yHi: number; side: 'left' | 'right'; thickness: number }
  | {
      axis: 'o';
      start: { x: number; y: number };
      end: { x: number; y: number };
      thickness: number;
      /** Degrees CCW — module local +X aligns with wall direction. */
      orientationDeg: number;
      /** Unit normal pointing into the room (not along wall). */
      inwardX: number;
      inwardY: number;
    };

export interface WallModulePosition {
  id: string;
  x: number;
  y: number;
  orientation?: number;
}

function boundsFromWalls(walls: Space['walls']) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const w of walls) {
    for (const p of [w.start, w.end]) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

function aabbOf(polygon: { x: number; y: number }[]) {
  if (polygon.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function classifyWalls(
  walls: Space['walls'],
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
): WallEdge[] {
  const out: WallEdge[] = [];
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  for (const w of walls) {
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    const len = Math.hypot(dx, dy);
    if (len <= EPS) continue;
    if (Math.abs(dy) <= EPS && Math.abs(dx) > EPS) {
      const y = (w.start.y + w.end.y) / 2;
      const xLo = Math.min(w.start.x, w.end.x);
      const xHi = Math.max(w.start.x, w.end.x);
      out.push({ axis: 'h', y, xLo, xHi, side: y <= cy ? 'top' : 'bottom', thickness: w.thickness });
    } else if (Math.abs(dx) <= EPS && Math.abs(dy) > EPS) {
      const x = (w.start.x + w.end.x) / 2;
      const yLo = Math.min(w.start.y, w.end.y);
      const yHi = Math.max(w.start.y, w.end.y);
      out.push({ axis: 'v', x, yLo, yHi, side: x <= cx ? 'left' : 'right', thickness: w.thickness });
    } else if (len >= MIN_OBLIQUE_SPAN_MM) {
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const midX = (w.start.x + w.end.x) / 2;
      const midY = (w.start.y + w.end.y) / 2;
      const toCenterX = cx - midX;
      const toCenterY = cy - midY;
      const dot = nx * toCenterX + ny * toCenterY;
      const sign = dot >= 0 ? 1 : -1;
      out.push({
        axis: 'o',
        start: { x: w.start.x, y: w.start.y },
        end: { x: w.end.x, y: w.end.y },
        thickness: w.thickness,
        orientationDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
        inwardX: nx * sign,
        inwardY: ny * sign,
      });
    }
  }
  return out;
}

function footprintFor(width: number, depth: number, orientation = 0) {
  const rot = ((Math.round(orientation / 90) % 2) + 2) % 2;
  return rot === 1 ? { width: depth, depth: width } : { width, depth };
}

function moduleOnWallEdge(
  m: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>,
  edge: WallEdge,
  tol = 80
): boolean {
  if (edge.axis === 'o') {
    const θ = ((m.orientation ?? edge.orientationDeg) * Math.PI) / 180;
    const cos = Math.cos(θ);
    const sin = Math.sin(θ);
    const cx = m.x + (m.width * cos - m.depth * sin) / 2;
    const cy = m.y + (m.width * sin + m.depth * cos) / 2;
    const vx = edge.end.x - edge.start.x;
    const vy = edge.end.y - edge.start.y;
    const len = Math.hypot(vx, vy) || 1;
    const ux = vx / len;
    const uy = vy / len;
    const relX = cx - edge.start.x;
    const relY = cy - edge.start.y;
    const along = relX * ux + relY * uy;
    if (along < -tol || along > len + tol) return false;
    const dist = Math.abs(relX * edge.inwardX + relY * edge.inwardY);
    return dist <= tol + m.depth;
  }
  const box = aabbOf(modulePlanCorners(m))!;
  if (edge.axis === 'h') {
    const backY = edge.side === 'top' ? box.minY : box.maxY;
    return Math.abs(backY - (edge.y + (edge.side === 'top' ? edge.thickness / 2 : -edge.thickness / 2))) <= tol;
  }
  const backX = edge.side === 'left' ? box.minX : box.maxX;
  return Math.abs(backX - (edge.x + (edge.side === 'left' ? edge.thickness / 2 : -edge.thickness / 2))) <= tol;
}

function pickWallEdgeForModule(room: Space, mod: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>): WallEdge | null {
  const poly = roomPolygon(room);
  const bounds = boundsFromWalls(room.walls) ?? aabbOf(poly);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds);
  const box = aabbOf(modulePlanCorners(mod))!;
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  let best: { edge: WallEdge; dist: number } | null = null;
  for (const e of edges) {
    if (e.axis === 'o') {
      const vx = e.end.x - e.start.x;
      const vy = e.end.y - e.start.y;
      const len = Math.hypot(vx, vy) || 1;
      const ux = vx / len;
      const uy = vy / len;
      const relX = cx - e.start.x;
      const relY = cy - e.start.y;
      const along = relX * ux + relY * uy;
      if (along < 0 || along > len) continue;
      const d = Math.abs(relX * e.inwardX + relY * e.inwardY);
      if (!best || d < best.dist) best = { edge: e, dist: d };
      continue;
    }
    if (e.axis === 'h') {
      if (cx < e.xLo - EPS || cx > e.xHi + EPS) continue;
      const d = Math.abs(cy - e.y);
      if (!best || d < best.dist) best = { edge: e, dist: d };
    } else {
      if (cy < e.yLo - EPS || cy > e.yHi + EPS) continue;
      const d = Math.abs(cx - e.x);
      if (!best || d < best.dist) best = { edge: e, dist: d };
    }
  }
  return best?.edge ?? null;
}

export interface WallRunRebalanceResult {
  positions: WallModulePosition[];
  gapMm: number;
  wallEdge: WallEdge | null;
}

export function edgeSpanMm(edge: WallEdge): number {
  if (edge.axis === 'o') {
    const len = Math.hypot(edge.end.x - edge.start.x, edge.end.y - edge.start.y);
    return Math.max(0, len - edge.thickness);
  }
  return edge.axis === 'h' ? edge.xHi - edge.xLo - edge.thickness : edge.yHi - edge.yLo - edge.thickness;
}

/** Longest horizontal wall edge with at least 1200 mm usable span. */
export function findLongestHorizontalWallEdge(room: Space): WallEdge | null {
  const bounds = boundsFromWalls(room.walls);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds).filter((e) => e.axis === 'h');
  let best: WallEdge | null = null;
  let bestSpan = 0;
  for (const e of edges) {
    if (e.axis !== 'h') continue;
    const span = edgeSpanMm(e);
    if (span >= 1200 && span > bestSpan) {
      bestSpan = span;
      best = e;
    }
  }
  return best;
}

/** Longest wall edge (horizontal or vertical) with ≥1200 mm span — rev 13 P0 galley/L-shape support. */
export function findBestKitchenRunEdge(room: Space): WallEdge | null {
  const bounds = boundsFromWalls(room.walls);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds);
  let best: WallEdge | null = null;
  let bestSpan = 0;
  for (const e of edges) {
    const span = edgeSpanMm(e);
    if (span >= 1200 && span > bestSpan) {
      bestSpan = span;
      best = e;
    }
  }
  return best;
}

export interface GalleyWallPair {
  primary: WallEdge;
  secondary: WallEdge;
}

export interface LShapeWallCorner {
  /** Longer run leg (≥1200 mm span). */
  primary: WallEdge;
  /** Perpendicular leg at shared corner (≥900 mm span). */
  secondary: WallEdge;
}

function edgeEndpoints(edge: WallEdge): { x: number; y: number }[] {
  if (edge.axis === 'h') return [{ x: edge.xLo, y: edge.y }, { x: edge.xHi, y: edge.y }];
  if (edge.axis === 'v') return [{ x: edge.x, y: edge.yLo }, { x: edge.x, y: edge.yHi }];
  return [edge.start, edge.end];
}

function edgesShareCorner(a: WallEdge, b: WallEdge, tol = EPS + 40): boolean {
  for (const pa of edgeEndpoints(a)) {
    for (const pb of edgeEndpoints(b)) {
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y) <= tol) return true;
    }
  }
  return false;
}

function edgeDirectionDeg(edge: WallEdge): number {
  if (edge.axis === 'h') return 0;
  if (edge.axis === 'v') return 90;
  return edge.orientationDeg;
}

function edgesParallel(a: WallEdge, b: WallEdge, tolDeg = 12): boolean {
  const da = edgeDirectionDeg(a);
  const db = edgeDirectionDeg(b);
  const diff = Math.abs(((da - db + 180) % 360) - 180);
  return diff <= tolDeg;
}

function edgesMeetAtCorner(a: WallEdge, b: WallEdge, tol = EPS + 40): boolean {
  if (a.axis === b.axis) return false;
  if (a.axis === 'o' || b.axis === 'o') return false;
  const h = a.axis === 'h' ? a : b.axis === 'h' ? b : null;
  const v = a.axis === 'v' ? a : b.axis === 'v' ? b : null;
  if (!h || !v) return false;
  const cornerX = v.x;
  const cornerY = h.y;
  const onH = cornerX >= h.xLo - tol && cornerX <= h.xHi + tol;
  const onV = cornerY >= v.yLo - tol && cornerY <= v.yHi + tol;
  return onH && onV;
}

/** L-shape kitchen: two perpendicular axis-aligned walls meeting at a corner (rev 14 P0). */
export function findLShapeWallCorner(room: Space): LShapeWallCorner | null {
  const bounds = boundsFromWalls(room.walls);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds);
  let best: { primary: WallEdge; secondary: WallEdge; score: number } | null = null;

  for (const a of edges) {
    for (const b of edges) {
      if (a === b || a.axis === b.axis) continue;
      if (!edgesMeetAtCorner(a, b)) continue;
      const spanA = edgeSpanMm(a);
      const spanB = edgeSpanMm(b);
      if (spanA < 1200 && spanB < 1200) continue;
      if (spanA < MIN_OBLIQUE_LEG_MM || spanB < MIN_OBLIQUE_LEG_MM) continue;
      const primary = spanA >= spanB ? a : b;
      const secondary = spanA >= spanB ? b : a;
      const score = spanA + spanB;
      if (!best || score > best.score) best = { primary, secondary, score };
    }
  }
  return best ? { primary: best.primary, secondary: best.secondary } : null;
}

/**
 * Polygon kitchen corner — any two non-parallel walls sharing a vertex (rev 16 P0).
 * Covers oblique legs meeting axis-aligned runs (peninsula / diagonal-primary rooms).
 */
export function findPolygonCornerPair(room: Space): LShapeWallCorner | null {
  const bounds = boundsFromWalls(room.walls);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds);
  let best: { primary: WallEdge; secondary: WallEdge; score: number } | null = null;

  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const a = edges[i]!;
      const b = edges[j]!;
      if (!edgesShareCorner(a, b)) continue;
      if (edgesParallel(a, b)) continue;
      const spanA = edgeSpanMm(a);
      const spanB = edgeSpanMm(b);
      if (spanA < MIN_OBLIQUE_LEG_MM || spanB < MIN_OBLIQUE_LEG_MM) continue;
      if (spanA < 1200 && spanB < 1200) continue;
      const primary = spanA >= spanB ? a : b;
      const secondary = spanA >= spanB ? b : a;
      const score = spanA + spanB;
      if (!best || score > best.score) best = { primary, secondary, score };
    }
  }
  return best ? { primary: best.primary, secondary: best.secondary } : null;
}

/** Two parallel walls with overlapping run span (galley / double-run kitchens). */
export function findGalleyWallPair(room: Space): GalleyWallPair | null {
  const bounds = boundsFromWalls(room.walls);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds);
  const horiz = edges.filter((e): e is Extract<WallEdge, { axis: 'h' }> => e.axis === 'h');
  for (let i = 0; i < horiz.length; i++) {
    for (let j = i + 1; j < horiz.length; j++) {
      const a = horiz[i]!;
      const b = horiz[j]!;
      if (a.side === b.side) continue;
      const xLo = Math.max(a.xLo, b.xLo);
      const xHi = Math.min(a.xHi, b.xHi);
      const overlap = xHi - xLo - Math.max(a.thickness, b.thickness);
      if (overlap < 1200) continue;
      const spanA = edgeSpanMm(a);
      const spanB = edgeSpanMm(b);
      return spanA >= spanB ? { primary: a, secondary: b } : { primary: b, secondary: a };
    }
  }
  const vert = edges.filter((e): e is Extract<WallEdge, { axis: 'v' }> => e.axis === 'v');
  for (let i = 0; i < vert.length; i++) {
    for (let j = i + 1; j < vert.length; j++) {
      const a = vert[i]!;
      const b = vert[j]!;
      if (a.side === b.side) continue;
      const yLo = Math.max(a.yLo, b.yLo);
      const yHi = Math.min(a.yHi, b.yHi);
      const overlap = yHi - yLo - Math.max(a.thickness, b.thickness);
      if (overlap < 1200) continue;
      const spanA = edgeSpanMm(a);
      const spanB = edgeSpanMm(b);
      return spanA >= spanB ? { primary: a, secondary: b } : { primary: b, secondary: a };
    }
  }
  return null;
}

/** Equal-gap layout on a known wall edge (no prior on-wall detection). */
export function layoutModulesOnWallEdge(
  edge: WallEdge,
  modules: Array<Pick<Module, 'id' | 'width' | 'depth' | 'orientation'>>,
  opts?: { endInsetMm?: number }
): { positions: WallModulePosition[]; gapMm: number; fits: boolean } {
  const half = edge.thickness / 2;
  const endInsetMm = opts?.endInsetMm ?? half;
  const fitsSpan = (span: number, widths: number[]) =>
    widths.reduce((total, width) => total + width, 0) <= span - 2 * endInsetMm + 0.01;

  if (edge.axis === 'o') {
    const vx = edge.end.x - edge.start.x;
    const vy = edge.end.y - edge.start.y;
    const len = Math.hypot(vx, vy);
    const spanLengthMm = Math.max(0, len - edge.thickness);
    const ux = vx / len;
    const uy = vy / len;
    const widths = modules.map((m) => m.width);
    const { offsetsMm, gapMm } = computeRunPlacement({
      spanLengthMm,
      moduleWidthsMm: widths,
      endInsetMm,
      cornerFlush: true,
    });
    const positions = modules.map((m, i) => {
      const along = offsetsMm[i]! + half;
      const innerX = edge.start.x + ux * along + edge.inwardX * half;
      const innerY = edge.start.y + uy * along + edge.inwardY * half;
      return {
        id: m.id,
        x: Math.round(innerX),
        y: Math.round(innerY),
        orientation: edge.orientationDeg,
      };
    });
    return { positions, gapMm, fits: fitsSpan(spanLengthMm, widths) };
  }

  const spanLengthMm =
    edge.axis === 'h' ? edge.xHi - edge.xLo - edge.thickness : edge.yHi - edge.yLo - edge.thickness;
  const footprints = modules.map(m => aabbOf(modulePlanCorners({ ...m, x: 0, y: 0 }))!);
  const widths = footprints.map(b => edge.axis === 'h' ? b.maxX - b.minX : b.maxY - b.minY);
  const { offsetsMm, gapMm } = computeRunPlacement({
    spanLengthMm,
    moduleWidthsMm: widths,
    endInsetMm,
    cornerFlush: true,
  });

  const positions = modules.map((m, i) => {
    const box = footprints[i]!;
    const along = offsetsMm[i]! + (edge.axis === 'h' ? edge.xLo : edge.yLo) + half;
    if (edge.axis === 'h') {
      const y = edge.side === 'top' ? edge.y + half - box.minY : edge.y - half - box.maxY;
      return { id: m.id, x: Math.round(along - box.minX), y: Math.round(y) };
    }
    const x = edge.side === 'left' ? edge.x + half - box.minX : edge.x - half - box.maxX;
    return { id: m.id, x: Math.round(x), y: Math.round(along - box.minY) };
  });

  return { positions, gapMm, fits: fitsSpan(spanLengthMm, widths) };
}

/** Recompute equal-gap positions for base/wall modules sharing a wall run. */
export function rebalanceWallRun(
  room: Space,
  moduleIds: string[],
  opts?: { endInsetMm?: number }
): WallRunRebalanceResult | null {
  if (moduleIds.length === 0) return null;
  const mods = [...new Set(moduleIds)]
    .map((id) => room.modules.find((m) => m.id === id))
    .filter((m): m is Module => !!m);
  if (mods.length === 0) return null;

  const band = planElevationBand(mods[0]!.type);
  const runMods = mods.filter((m) => planElevationBand(m.type) === band);
  const edge = pickWallEdgeForModule(room, runMods[0]!);
  if (!edge) return null;

  const onWall = runMods.filter((m) => moduleOnWallEdge(m, edge));
  if (onWall.length === 0) return null;

  const sorted = [...onWall].sort((a, b) => {
    if (edge.axis === 'o') {
      const vx = edge.end.x - edge.start.x;
      const vy = edge.end.y - edge.start.y;
      const len = Math.hypot(vx, vy) || 1;
      const ux = vx / len;
      const uy = vy / len;
      const aAlong = (a.x - edge.start.x) * ux + (a.y - edge.start.y) * uy;
      const bAlong = (b.x - edge.start.x) * ux + (b.y - edge.start.y) * uy;
      return aAlong - bAlong;
    }
    if (edge.axis === 'h') return a.x - b.x;
    return a.y - b.y;
  });

  const layout = layoutModulesOnWallEdge(
    edge,
    sorted.map((m) => ({ id: m.id, width: m.width, depth: m.depth, orientation: m.orientation })),
    opts
  );
  if (!layout.fits) return null;

  return { positions: layout.positions, gapMm: layout.gapMm, wallEdge: edge };
}

/** Place a catalog module and expand/rebalance the wall run it joins. */
export function placeModuleWithRunSolver(opts: PlacementOpts & { newModuleId: string }) {
  const placed = placeModule(opts);
  const room = opts.room;
  const band = planElevationBand(opts.candidateType);
  const peers = room.modules
    .filter((m) => m.id !== opts.ignoreId && planElevationBand(m.type) === band)
    .map((m) => m.id);
  const allIds = [...peers, opts.newModuleId];
  const rebalanced = rebalanceWallRun(
    {
      ...room,
      modules: [
        ...room.modules,
        {
          id: opts.newModuleId,
          type: opts.candidateType ?? 'base',
          x: placed.x,
          y: placed.y,
          width: opts.width,
          height: 720,
          depth: opts.depth,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'mdf-18',
          orientation: placed.suggestedOrientation ?? opts.orientation ?? 0,
        },
      ],
    },
    allIds
  );

  if (!rebalanced || rebalanced.positions.length <= 1) {
    return placed;
  }

  const mine = rebalanced.positions.find((p) => p.id === opts.newModuleId);
  if (!mine) return placed;

  return {
    ...placed,
    x: mine.x,
    y: mine.y,
    runGapMm: rebalanced.gapMm,
    runRebalanced: true,
  };
}

export function collectRunModuleIds(room: Space, newModule: Module): string[] {
  const edge = pickWallEdgeForModule(room, newModule);
  if (!edge) return [newModule.id];
  const band = planElevationBand(newModule.type);
  return room.modules
    .filter((m) => m.id !== newModule.id && planElevationBand(m.type) === band && moduleOnWallEdge(m, edge))
    .map((m) => m.id)
    .concat(newModule.id);
}
