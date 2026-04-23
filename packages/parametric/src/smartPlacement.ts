/**
 * Smart cabinet placement.
 *
 * Given a candidate drop point (mm in the room's plan space), the existing
 * walls and modules in the room, and the cabinet's own dimensions, return a
 * snapped position + orientation that:
 *
 *  1. **Snaps to nearest wall** when the drop is within `wallSnapThreshold` mm
 *     of any wall segment. The cabinet's back face is flushed to the wall and
 *     its rotation is set so the front faces away from the wall.
 *  2. **Avoids collisions** with other modules. If the snapped pose intersects
 *     another module's footprint AABB, we slide along the wall direction until
 *     a free slot is found (up to `maxSlideAttempts` steps).
 *  3. **Falls back to the raw drop** when neither a wall is close nor a free
 *     slot can be located — the user gets at-cursor placement instead of a
 *     surprise snap halfway across the room.
 *
 * The function is pure (no React, no Three.js); the canvas drop handler calls
 * it before dispatching `addModule`. Unit tests live in
 * `smartPlacement.test.ts`.
 */
import type { Module, Wall, Point2D } from '@lamna/types';

export interface SmartPlacementInput {
  /** Drop point in plan-space mm (room-local origin). */
  drop: Point2D;
  /** Footprint of the candidate module. */
  width: number;
  depth: number;
  /** Existing walls in the active room. */
  walls: Wall[];
  /** Existing modules in the active room. */
  modules: Pick<Module, 'id' | 'x' | 'y' | 'width' | 'depth' | 'orientation'>[];
  /** Default orientation if no wall snap fires (deg ccw). */
  defaultOrientation?: number;
  /**
   * Snap radius in mm (default 600 — Infurnia-style aggressive snap).
   * Walls farther than this are ignored.
   */
  wallSnapThreshold?: number;
  /** Slide step when collision avoidance kicks in (mm). */
  slideStepMm?: number;
  /** How many slide attempts before giving up. */
  maxSlideAttempts?: number;
}

export interface SmartPlacementResult {
  position: Point2D;
  orientation: number;
  /** Whether we snapped to a wall (true) or kept the raw drop. */
  snappedToWall: boolean;
  /** Wall id we snapped to (when applicable). */
  wallId?: string;
  /** True if a collision was detected and we slid the cabinet. */
  slid: boolean;
  /** True if no free slot was found and we fell back to the original drop. */
  fellBack: boolean;
}

/** Distance from point P to segment AB; signed perpendicular for normal computation. */
function projectPointToSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): { dist: number; t: number; foot: Point2D; normal: Point2D; direction: Point2D } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6)
    return {
      dist: Math.hypot(p.x - a.x, p.y - a.y),
      t: 0,
      foot: { x: a.x, y: a.y },
      normal: { x: 0, y: 1 },
      direction: { x: 1, y: 0 },
    };
  const tRaw = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  const t = Math.max(0, Math.min(1, tRaw));
  const foot = { x: a.x + dx * t, y: a.y + dy * t };
  const len = Math.sqrt(len2);
  const direction = { x: dx / len, y: dy / len };
  // Right-hand normal of direction.
  const normal = { x: -direction.y, y: direction.x };
  // Flip normal so it points toward p.
  const sign = (p.x - foot.x) * normal.x + (p.y - foot.y) * normal.y >= 0 ? 1 : -1;
  return {
    dist: Math.hypot(p.x - foot.x, p.y - foot.y),
    t,
    foot,
    normal: { x: normal.x * sign, y: normal.y * sign },
    direction,
  };
}

/** AABB-vs-AABB overlap with a small tolerance to permit edge-touching. */
function aabbOverlap(
  ax: number,
  ay: number,
  aw: number,
  ad: number,
  bx: number,
  by: number,
  bw: number,
  bd: number,
  tol = 1
): boolean {
  return (
    ax + aw - tol > bx &&
    bx + bw - tol > ax &&
    ay + ad - tol > by &&
    by + bd - tol > ay
  );
}

/**
 * Compute the cabinet's plan footprint AABB at a given centre + orientation.
 * The cabinet model uses width along its X (front-facing) and depth along Y;
 * orientation is degrees ccw.
 */
function footprintAabb(
  centre: Point2D,
  width: number,
  depth: number,
  orientationDeg: number
) {
  const rad = (orientationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const w = width * cos + depth * sin;
  const d = width * sin + depth * cos;
  return { x: centre.x - w / 2, y: centre.y - d / 2, w, d };
}

function gapBetweenAABBs(
  a: { x: number; y: number; w: number; d: number },
  b: { x: number; y: number; w: number; d: number }
): number {
  const dx =
    a.x + a.w <= b.x ? b.x - (a.x + a.w) : b.x + b.w <= a.x ? a.x - (b.x + b.w) : 0;
  const dy =
    a.y + a.d <= b.y ? b.y - (a.y + a.d) : b.y + b.d <= a.y ? a.y - (b.y + b.d) : 0;
  if (dx === 0 && dy === 0) return 0;
  if (dx > 0 && dy > 0) return Math.min(dx, dy);
  return dx > 0 ? dx : dy;
}

/** Minimum separation gap between probe AABB and any module (mm). */
function minSideClearanceMm(
  probe: { x: number; y: number; w: number; d: number },
  modules: SmartPlacementInput['modules']
): number {
  let best = Infinity;
  for (const m of modules) {
    const mw = m.width ?? 0;
    const md = m.depth ?? 0;
    const b = footprintAabb({ x: m.x ?? 0, y: m.y ?? 0 }, mw, md, m.orientation ?? 0);
    const g = gapBetweenAABBs(probe, b);
    best = Math.min(best, g);
  }
  return best === Infinity ? 10_000 : best;
}

export function smartPlace(input: SmartPlacementInput): SmartPlacementResult {
  const {
    drop,
    width,
    depth,
    walls,
    modules,
    defaultOrientation = 0,
    wallSnapThreshold = 600,
    slideStepMm = 50,
    maxSlideAttempts = 40,
  } = input;

  // 1. Locate the nearest wall within threshold (straight walls only — arc
  //    walls fall back to no-snap to avoid surprising rotations).
  let best:
    | {
        wallId: string;
        dist: number;
        foot: Point2D;
        normal: Point2D;
        direction: Point2D;
      }
    | null = null;
  for (const w of walls) {
    if (!w.start || !w.end) continue;
    const proj = projectPointToSegment(drop, w.start, w.end);
    if (proj.dist > wallSnapThreshold) continue;
    if (!best || proj.dist < best.dist) {
      best = {
        wallId: w.id,
        dist: proj.dist,
        foot: proj.foot,
        normal: proj.normal,
        direction: proj.direction,
      };
    }
  }

  let position: Point2D;
  let orientation: number;
  let snappedToWall = false;
  let wallId: string | undefined;

  if (best) {
    // Place the cabinet so its back rests on the wall: centre = foot + normal * (depth/2).
    position = {
      x: best.foot.x + best.normal.x * (depth / 2),
      y: best.foot.y + best.normal.y * (depth / 2),
    };
    // Orientation: cabinet's "front" faces +X by convention. Rotate so the
    // cabinet's local +Y (depth axis) aligns with the inward normal.
    orientation =
      (Math.atan2(best.normal.y, best.normal.x) * 180) / Math.PI - 90;
    snappedToWall = true;
    wallId = best.wallId;
  } else {
    position = { x: drop.x, y: drop.y };
    orientation = defaultOrientation;
  }

  // 2. Collision avoidance. Slide along the wall direction (or +X for
  //    no-wall drops) until a free slot is found.
  const slideDir: Point2D = best
    ? best.direction
    : { x: 1, y: 0 };

  let slid = false;
  let fellBack = false;
  const anchor = { ...position };
  let pick: { trial: Point2D; attempt: number; score: number } | null = null;
  for (let attempt = 0; attempt < maxSlideAttempts; attempt++) {
    const trial = { ...position };
    const sign = attempt % 2 === 0 ? 1 : -1;
    const offset = Math.ceil(attempt / 2) * slideStepMm;
    trial.x += slideDir.x * offset * sign;
    trial.y += slideDir.y * offset * sign;
    const probe = footprintAabb(trial, width, depth, orientation);
    const collides = modules.some((m) => {
      const mw = m.width ?? 0;
      const md = m.depth ?? 0;
      const mFp = footprintAabb(
        { x: m.x ?? 0, y: m.y ?? 0 },
        mw,
        md,
        m.orientation ?? 0
      );
      return aabbOverlap(probe.x, probe.y, probe.w, probe.d, mFp.x, mFp.y, mFp.w, mFp.d);
    });
    if (!collides) {
      const gap = minSideClearanceMm(probe, modules);
      const dist = Math.hypot(trial.x - anchor.x, trial.y - anchor.y);
      const score = gap * 1_000_000 - dist;
      if (!pick || score > pick.score) pick = { trial, attempt, score };
    }
  }

  if (pick) {
    slid = pick.attempt > 0;
    position = pick.trial;
    return {
      position,
      orientation,
      snappedToWall,
      ...(wallId !== undefined ? { wallId } : {}),
      slid,
      fellBack,
    };
  }

  // 3. No free slot — return the raw drop with default orientation.
  fellBack = true;
  return {
    position: drop,
    orientation: defaultOrientation,
    snappedToWall: false,
    slid: false,
    fellBack,
  };
}
