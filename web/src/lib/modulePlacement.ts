import type { Module, ModuleStyle, Point2D, Space, Wall } from '@lamna/types';
import {
  computeAdjacentSwingDoorWarnings,
  computeOutsideRoomWarnings,
} from '@lamna/parametric';
import { roomPolygon } from './geometry';
import { planElevationBand } from './planElevationBand';

/** Map module id → door style for swing-clearance checks (T-W7a). */
export function buildDoorStyleMap(
  room: Pick<Space, 'moduleStyles'>
): Record<string, ModuleStyle['doorStyle'] | undefined> {
  const o: Record<string, ModuleStyle['doorStyle'] | undefined> = {};
  for (const s of room.moduleStyles ?? []) o[s.moduleId] = s.doorStyle;
  return o;
}

/**
 * Module placement helper used by FurnishTool / drag-drop / catalog "Place"
 * actions. Solves three problems the raw `addModule` call leaves open:
 *
 *  1. The cursor lands somewhere that pokes outside the room or sits on a
 *     wall — modules end up half-clipped through the wall.
 *  2. Placing a second module on top of the first (because the user just
 *     clicks somewhere reasonable, not pixel-perfectly next to the previous
 *     cabinet).
 *  3. No notion of "this cabinet is supposed to live against a wall".
 *
 * The result is a position that:
 *  - Is fully inside the room AABB (clipped, not overlapping the wall line).
 *  - Snaps the module's *back edge* to the closest axis-aligned wall when the
 *    cursor is within `wallSnapMm` of one (so a row of cabinets all share a
 *    back line).
 *  - Slides along that wall to the nearest free slot if existing modules
 *    overlap the chosen spot, leaving `gapMm` between neighbours.
 *
 * Set {@link PlacementOpts.autoRotateNearWall} to try 0°/90°/180°/270° and pick
 * the best wall snap (Infurnia-style). Omit it when moving an existing module
 * so the user’s rotation is preserved.
 */

export interface PlacementOpts {
  /** Cursor / desired top-left of the module footprint, in world mm. */
  desired: Point2D;
  /** Catalog-defined width (X) before orientation is applied. */
  width: number;
  /** Catalog-defined depth (Y) before orientation is applied. */
  depth: number;
  /** Module orientation in degrees. 90 / 270 swap width and depth. */
  orientation?: number;
  /** Target room. Walls + existing modules drive the snap. */
  room: Space;
  /** Module to ignore (used when *moving* an existing module). */
  ignoreId?: string;
  /** Distance under which a wall is considered "to snap to" (mm). */
  wallSnapMm?: number;
  /** Padding to keep between adjacent modules along the wall (mm). */
  gapMm?: number;
  /**
   * When true, evaluates four axis-aligned rotations and picks the one with
   * the strongest wall / neighbour snap (ties broken by distance to `desired`).
   */
  autoRotateNearWall?: boolean;
  /** T-W7b — when true, skip snapping module corner to a room interior corner. */
  suppressCornerSnap?: boolean;
  /** T-W7b — distance under which a room corner snap applies (mm). Default 100. */
  cornerSnapThresholdMm?: number;
  /** T-W7a — door style for the cabinet being placed (from K&W / style row). */
  candidateDoorStyle?: ModuleStyle['doorStyle'];
  /** T-W7a — neighbour module id → door style (from `room.moduleStyles`). */
  moduleDoorStyles?: Record<string, ModuleStyle['doorStyle'] | undefined>;
  /** Wall-band placement — upper (wall/loft) vs floor (base/tall) overlap sets. */
  candidateType?: Module['type'];
}

export interface PlacementResult {
  x: number;
  y: number;
  /** Effective footprint after applying orientation, for callers that want to
   *  draw a ghost or inspect the shifted position. */
  footprint: { width: number; depth: number };
  /** Coarse description of how the position was determined — handy for HUD
   *  feedback ("snapped to wall · slid past 2 modules"). */
  snappedTo: 'wall' | 'wall+modules' | 'modules' | 'aabb' | 'none';
  /** Set when {@link PlacementOpts.autoRotateNearWall} picked a rotation. */
  suggestedOrientation?: number;
  /** T-W7b — true when position was nudged onto a room interior corner. */
  cornerSnapped?: boolean;
  /** T-W7a — placement diagnostics merged onto new modules. */
  placementWarnings?: string[];
}

interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

const EPS = 0.5; // 0.5mm tolerance for "axis aligned"

/** Apply 90° rotations to a (width, depth) pair. Other angles fall back to
 *  the un-rotated footprint — modules never store oblique orientations
 *  through the Inspector today. */
function footprintFor(width: number, depth: number, orientation = 0) {
  const rot = ((Math.round(orientation / 90) % 2) + 2) % 2;
  return rot === 1 ? { width: depth, depth: width } : { width, depth };
}

function clamp(v: number, lo: number, hi: number) {
  if (hi < lo) return lo;
  return Math.min(hi, Math.max(lo, v));
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.d <= b.y || b.y + b.d <= a.y);
}

function moduleRect(m: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>): Rect {
  const f = footprintFor(m.width, m.depth, m.orientation ?? 0);
  return { x: m.x, y: m.y, w: f.width, d: f.depth };
}

/** Polygon AABB; returns null for degenerate rooms (no walls). */
function aabbOf(polygon: Point2D[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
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

type WallEdge =
  | { axis: 'h'; y: number; xLo: number; xHi: number; side: 'top' | 'bottom'; thickness: number }
  | { axis: 'v'; x: number; yLo: number; yHi: number; side: 'left' | 'right'; thickness: number };

/** Classify each axis-aligned wall as N/S/E/W based on its position relative
 *  to the room AABB, so we know which way the module should "back up to". */
function classifyWalls(
  walls: Wall[],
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

/** Distance from the centre of `rect` to the wall, ignoring the wall's
 *  perpendicular extent. Used purely to pick *which* wall to snap to. */
function distanceToWall(rect: Rect, edge: WallEdge): number {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.d / 2;
  if (edge.axis === 'h') {
    if (cx < edge.xLo - EPS || cx > edge.xHi + EPS) return Infinity;
    return Math.abs(cy - edge.y);
  } else {
    if (cy < edge.yLo - EPS || cy > edge.yHi + EPS) return Infinity;
    return Math.abs(cx - edge.x);
  }
}

/** Move `rect` so it sits flush against the *inside face* of the given wall.
 *  Walls are stored as a centreline + thickness, so the inner face is offset
 *  by `thickness / 2` toward the room interior. Returns the wall-aligned
 *  axis the module is now free to slide along. */
function snapToWall(rect: Rect, edge: WallEdge): { rect: Rect; slideAxis: 'x' | 'y' } {
  const out = { ...rect };
  const half = edge.thickness / 2;
  if (edge.axis === 'h') {
    out.y = edge.side === 'top' ? edge.y + half : edge.y - half - rect.d;
    return { rect: out, slideAxis: 'x' };
  }
  out.x = edge.side === 'left' ? edge.x + half : edge.x - half - rect.w;
  return { rect: out, slideAxis: 'y' };
}

/** Find a non-overlapping position by sliding `rect` along `axis`. We
 *  consider the snapped position itself plus, for every blocker, the spots
 *  immediately before and after it (with `gap`). The candidate closest to
 *  the original desired coordinate wins, so the user gets "the cabinet
 *  appears next to the one I just placed" without surprising long jumps. */
function slideToFree(
  rect: Rect,
  axis: 'x' | 'y',
  blockers: Rect[],
  desired: number,
  gap: number,
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
): { rect: Rect; moved: boolean } | null {
  const candidates = new Set<number>([rect[axis]]);
  for (const b of blockers) {
    if (axis === 'x') {
      candidates.add(b.x + b.w + gap);
      candidates.add(b.x - rect.w - gap);
    } else {
      candidates.add(b.y + b.d + gap);
      candidates.add(b.y - rect.d - gap);
    }
  }
  const lo = axis === 'x' ? bounds.minX : bounds.minY;
  const hi = axis === 'x' ? bounds.maxX - rect.w : bounds.maxY - rect.d;
  let best: { rect: Rect; dist: number } | null = null;
  for (const raw of candidates) {
    const v = clamp(raw, lo, hi);
    const trial: Rect = { ...rect, [axis]: v } as Rect;
    if (blockers.some((b) => rectsOverlap(trial, b))) continue;
    const dist = Math.abs(v - desired);
    if (!best || dist < best.dist) best = { rect: trial, dist };
  }
  if (!best) return null;
  return { rect: best.rect, moved: best.rect[axis] !== rect[axis] };
}

/** Inset the room AABB by each side's wall thickness, so the resulting box
 *  is the *interior* the cabinet should live inside. We pick the largest
 *  thickness on each side (in case the user drew several short walls along
 *  one edge with mismatched thickness). */
/** T-W7b — snap the nearest footprint corner to a room interior corner when the cursor is close. */
function snapRectCornerToInteriorCorner(
  rect: Rect,
  desired: Point2D,
  ib: { minX: number; minY: number; maxX: number; maxY: number },
  threshold: number
): { rect: Rect; moved: boolean } | null {
  const corners: Point2D[] = [
    { x: ib.minX, y: ib.minY },
    { x: ib.maxX, y: ib.minY },
    { x: ib.maxX, y: ib.maxY },
    { x: ib.minX, y: ib.maxY },
  ];
  let best: { corner: Point2D; dist: number } | null = null;
  for (const c of corners) {
    const d = Math.hypot(desired.x - c.x, desired.y - c.y);
    if (d <= threshold && (!best || d < best.dist)) best = { corner: c, dist: d };
  }
  if (!best) return null;
  const rc: Point2D[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.d },
    { x: rect.x, y: rect.y + rect.d },
  ];
  let nearest = rc[0]!;
  let bestD = Infinity;
  for (const p of rc) {
    const d = Math.hypot(p.x - best.corner.x, p.y - best.corner.y);
    if (d < bestD) {
      bestD = d;
      nearest = p;
    }
  }
  const dx = best.corner.x - nearest.x;
  const dy = best.corner.y - nearest.y;
  if (Math.abs(dx) < EPS && Math.abs(dy) < EPS) return null;
  const next = { ...rect, x: rect.x + dx, y: rect.y + dy };
  return { rect: next, moved: true };
}

function interiorBounds(
  edges: WallEdge[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
): { minX: number; minY: number; maxX: number; maxY: number } {
  let top = 0, bottom = 0, left = 0, right = 0;
  for (const e of edges) {
    const half = e.thickness / 2;
    if (e.axis === 'h') {
      if (e.side === 'top') top = Math.max(top, half);
      else bottom = Math.max(bottom, half);
    } else {
      if (e.side === 'left') left = Math.max(left, half);
      else right = Math.max(right, half);
    }
  }
  return {
    minX: bounds.minX + left,
    minY: bounds.minY + top,
    maxX: bounds.maxX - right,
    maxY: bounds.maxY - bottom,
  };
}

function snapScore(snappedTo: PlacementResult['snappedTo']): number {
  switch (snappedTo) {
    case 'wall+modules':
      return 4;
    case 'wall':
      return 3;
    case 'modules':
      return 2;
    case 'aabb':
      return 1;
    default:
      return 0;
  }
}

function placeModuleAtOrientation(opts: PlacementOpts, orientationDeg: number): PlacementResult {
  const wallSnapMm = opts.wallSnapMm ?? 600;
  const gapMm = opts.gapMm ?? 0;
  const fp = footprintFor(opts.width, opts.depth, orientationDeg);

  const polygon = roomPolygon(opts.room);
  const aabb = aabbOf(polygon);
  const edges = aabb ? classifyWalls(opts.room.walls, aabb) : [];
  const bounds = aabb ? interiorBounds(edges, aabb) : null;

  let rect: Rect = { x: opts.desired.x, y: opts.desired.y, w: fp.width, d: fp.depth };
  let snappedTo: PlacementResult['snappedTo'] = 'none';
  let cornerSnapped = false;

  if (bounds) {
    const clipped: Rect = {
      ...rect,
      x: clamp(rect.x, bounds.minX, bounds.maxX - rect.w),
      y: clamp(rect.y, bounds.minY, bounds.maxY - rect.d),
    };
    if (clipped.x !== rect.x || clipped.y !== rect.y) snappedTo = 'aabb';
    rect = clipped;
    if (!opts.suppressCornerSnap) {
      const cornered = snapRectCornerToInteriorCorner(
        rect,
        opts.desired,
        bounds,
        opts.cornerSnapThresholdMm ?? 100
      );
      if (cornered) {
        rect = {
          ...cornered.rect,
          x: clamp(cornered.rect.x, bounds.minX, bounds.maxX - cornered.rect.w),
          y: clamp(cornered.rect.y, bounds.minY, bounds.maxY - cornered.rect.d),
        };
        if (cornered.moved) cornerSnapped = true;
      }
    }
  }

  let slideAxis: 'x' | 'y' | null = null;
  if (bounds) {
    let bestEdge: WallEdge | null = null;
    let bestDist = wallSnapMm;
    for (const e of edges) {
      const d = distanceToWall(rect, e);
      if (d < bestDist) {
        bestDist = d;
        bestEdge = e;
      }
    }
    if (bestEdge) {
      const snapped = snapToWall(rect, bestEdge);
      rect = snapped.rect;
      slideAxis = snapped.slideAxis;
      snappedTo = 'wall';
    }
    rect = {
      ...rect,
      x: clamp(rect.x, bounds.minX, bounds.maxX - rect.w),
      y: clamp(rect.y, bounds.minY, bounds.maxY - rect.d),
    };
  }

  const candidateBand = planElevationBand(opts.candidateType);
  const otherRects: Rect[] = opts.room.modules
    .filter(
      (m) => m.id !== opts.ignoreId && planElevationBand(m.type) === candidateBand
    )
    .map(moduleRect);

  const blockers = otherRects.filter((b) => rectsOverlap(rect, b));
  if (blockers.length > 0 && bounds) {
    const axis: 'x' | 'y' = slideAxis ?? (Math.abs(rect.x - opts.desired.x) <= Math.abs(rect.y - opts.desired.y) ? 'x' : 'y');
    const band: Rect[] = otherRects.filter((b) => {
      if (axis === 'x') return !(b.y + b.d <= rect.y || rect.y + rect.d <= b.y);
      return !(b.x + b.w <= rect.x || rect.x + rect.w <= b.x);
    });
    const desiredAxisVal = axis === 'x' ? opts.desired.x : opts.desired.y;
    const slid = slideToFree(rect, axis, band, desiredAxisVal, gapMm, bounds);
    if (slid) {
      rect = slid.rect;
      if (snappedTo === 'wall' && slid.moved) snappedTo = 'wall+modules';
      else if (slid.moved) snappedTo = 'modules';
    }
  }

  const candidateMod: Pick<Module, 'id' | 'x' | 'y' | 'width' | 'depth' | 'orientation'> = {
    id: '__candidate__',
    x: rect.x,
    y: rect.y,
    width: opts.width,
    depth: opts.depth,
    orientation: orientationDeg,
  };
  const neighbourModules = opts.room.modules.filter(
    (m) => m.id !== opts.ignoreId && planElevationBand(m.type) === candidateBand
  );
  const swingWarnings = computeAdjacentSwingDoorWarnings(
    candidateMod,
    opts.candidateDoorStyle,
    neighbourModules,
    opts.moduleDoorStyles
  );
  const outsideWarnings = computeOutsideRoomWarnings(candidateMod, polygon);
  const placementWarnings = [...new Set([...outsideWarnings, ...swingWarnings])];

  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    footprint: fp,
    snappedTo,
    ...(cornerSnapped ? { cornerSnapped: true } : {}),
    placementWarnings,
  };
}

/** Always set on module updates so stale tags clear when placement is fixed. */
export function placementWarningsField(placed: PlacementResult): { placementWarnings: string[] } {
  return { placementWarnings: placed.placementWarnings ?? [] };
}

export function placeModule(opts: PlacementOpts): PlacementResult {
  const baseOrientation = opts.orientation ?? 0;
  if (!opts.autoRotateNearWall) {
    return placeModuleAtOrientation(opts, baseOrientation);
  }
  let best: PlacementResult | null = null;
  let bestScore = -Infinity;
  for (const rot of [0, 90, 180, 270]) {
    const r = placeModuleAtOrientation({ ...opts, orientation: rot }, rot);
    const dist = Math.abs(r.x - opts.desired.x) + Math.abs(r.y - opts.desired.y);
    const score = snapScore(r.snappedTo) * 1_000_000 - dist;
    if (score > bestScore) {
      bestScore = score;
      best = { ...r, suggestedOrientation: rot };
    }
  }
  return best ?? placeModuleAtOrientation(opts, baseOrientation);
}
