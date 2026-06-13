import type { Module, Space } from '@lamna/types';
import { computeRunPlacement } from '@lamna/parametric';
import { planElevationBand } from './planElevationBand';
import { placeModule, type PlacementOpts } from './modulePlacement';
import { roomPolygon } from './geometry';

const EPS = 0.5;

type WallEdge =
  | { axis: 'h'; y: number; xLo: number; xHi: number; side: 'top' | 'bottom'; thickness: number }
  | { axis: 'v'; x: number; yLo: number; yHi: number; side: 'left' | 'right'; thickness: number };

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
    if (Math.abs(dy) <= EPS && Math.abs(dx) > EPS) {
      const y = (w.start.y + w.end.y) / 2;
      const xLo = Math.min(w.start.x, w.end.x);
      const xHi = Math.max(w.start.x, w.end.x);
      out.push({ axis: 'h', y, xLo, xHi, side: y < cy ? 'top' : 'bottom', thickness: w.thickness });
    } else if (Math.abs(dx) <= EPS && Math.abs(dy) > EPS) {
      const x = (w.start.x + w.end.x) / 2;
      const yLo = Math.min(w.start.y, w.end.y);
      const yHi = Math.max(w.start.y, w.end.y);
      out.push({ axis: 'v', x, yLo, yHi, side: x < cx ? 'left' : 'right', thickness: w.thickness });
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
  const fp = footprintFor(m.width, m.depth, m.orientation ?? 0);
  if (edge.axis === 'h') {
    const backY = edge.side === 'top' ? m.y : m.y + fp.depth;
    return Math.abs(backY - (edge.y + (edge.side === 'top' ? edge.thickness / 2 : -edge.thickness / 2))) <= tol;
  }
  const backX = edge.side === 'left' ? m.x : m.x + fp.width;
  return Math.abs(backX - (edge.x + (edge.side === 'left' ? edge.thickness / 2 : -edge.thickness / 2))) <= tol;
}

function pickWallEdgeForModule(room: Space, mod: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>): WallEdge | null {
  const poly = roomPolygon(room);
  const bounds = aabbOf(poly);
  if (!bounds) return null;
  const edges = classifyWalls(room.walls, bounds);
  const fp = footprintFor(mod.width, mod.depth, mod.orientation ?? 0);
  const cx = mod.x + fp.width / 2;
  const cy = mod.y + fp.depth / 2;
  let best: { edge: WallEdge; dist: number } | null = null;
  for (const e of edges) {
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
  positions: Array<{ id: string; x: number; y: number }>;
  gapMm: number;
  wallEdge: WallEdge | null;
}

/** Recompute equal-gap positions for base/wall modules sharing a wall run. */
export function rebalanceWallRun(
  room: Space,
  moduleIds: string[],
  opts?: { endInsetMm?: number }
): WallRunRebalanceResult | null {
  if (moduleIds.length === 0) return null;
  const mods = moduleIds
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
    if (edge.axis === 'h') return a.x - b.x;
    return a.y - b.y;
  });

  const half = edge.thickness / 2;
  const spanLengthMm =
    edge.axis === 'h' ? edge.xHi - edge.xLo - edge.thickness : edge.yHi - edge.yLo - edge.thickness;
  const endInsetMm = opts?.endInsetMm ?? half;

  const widths = sorted.map((m) => footprintFor(m.width, m.depth, m.orientation ?? 0).width);
  const { offsetsMm, gapMm } = computeRunPlacement({
    spanLengthMm,
    moduleWidthsMm: widths,
    endInsetMm,
    cornerFlush: true,
  });

  const positions = sorted.map((m, i) => {
    const fp = footprintFor(m.width, m.depth, m.orientation ?? 0);
    const along = offsetsMm[i]! + (edge.axis === 'h' ? edge.xLo : edge.yLo) + half;
    if (edge.axis === 'h') {
      const y =
        edge.side === 'top'
          ? edge.y + half
          : edge.y - half - fp.depth;
      return { id: m.id, x: Math.round(along), y: Math.round(y) };
    }
    const x =
      edge.side === 'left'
        ? edge.x + half
        : edge.x - half - fp.width;
    return { id: m.id, x: Math.round(x), y: Math.round(along) };
  });

  return { positions, gapMm, wallEdge: edge };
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
    .filter((m) => planElevationBand(m.type) === band && moduleOnWallEdge(m, edge))
    .map((m) => m.id)
    .concat(newModule.id);
}
