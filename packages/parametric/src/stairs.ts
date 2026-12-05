import type { Point2D, Stair } from '@lamna/types';

/**
 * Stair geometry helpers — produce the tread polygons and the stair envelope
 * so the 2D plan and 3D preview can render the same primitive without
 * duplicating maths.
 */

export interface TreadGeometry {
  /** Tread polygon (4 corners, mm). */
  polygon: Point2D[];
  /** Step number, 1-indexed (1 = bottom). */
  index: number;
  /** Riser top in mm above the floor slab. */
  topZ: number;
  /**
   * `true` when this entry is the platform between two flights of a
   * turning stair (L / U / winder). Renderers can extrude landings as
   * one piece (full height down to the floor below) so they read as
   * structural slabs rather than another tread.
   */
  isLanding?: boolean;
}

export interface StairFootprint {
  /** All tread polygons (plan view). */
  treads: TreadGeometry[];
  /** Total run length (mm), measured along the long axis. */
  totalRun: number;
  /** Total rise (mm). */
  totalRise: number;
  /** Bounding polygon for plan rendering / collision. */
  envelope: Point2D[];
  /**
   * Per-side polylines walking the front-outer corner of every tread along
   * the flight, sorted bottom→top. Each point is { p, z } in plan-mm and
   * mm-above-slab so railing rendering doesn't have to reverse-engineer
   * turn direction from the tread array.
   */
  railPath: { left: Array<{ p: Point2D; z: number }>; right: Array<{ p: Point2D; z: number }> };
}

/** The edge a person crosses when entering a tread from below. */
export function stairTreadFront(s: Pick<Stair, 'kind' | 'steps' | 'turn'>, t: TreadGeometry) {
  const upper = t.index > Math.floor(s.steps / 2);
  const corners = s.kind === 'spiral' ? [0, 1, 3] :
    s.kind === 'L' && upper ? (s.turn === 'left' ? [3, 2, 0] : [0, 1, 3]) :
      s.kind === 'U' && upper ? [1, 2, 0] : [0, 3, 1];
  return corners.map(i => t.polygon[i]!) as [Point2D, Point2D, Point2D];
}

/** Seat the 80 mm beam below the tread, with clearance for the slope to the next one. */
export function stairMonoStringerDropMm(riserHeight: number) {
  return riserHeight + 83;
}

/**
 * Sawtooth profile for an open-stringer stair. Returns one closed
 * polyline (in the stringer's local 2D space) per side; the renderer
 * extrudes it perpendicular to the flight to get a notched plate.
 *
 * The profile rises step by step: each tread carves out a rectangular
 * notch of `treadDepth × riserHeight`, leaving a triangular tooth below
 * each step. `dropBelowFirst` is the depth from the first tread's nose
 * down to the floor along the bottom edge.
 */
export function buildSawtoothProfile(
  steps: number,
  treadDepth: number,
  riserHeight: number,
  thickness = 30,
  dropBelowFirst = 200
): Array<{ x: number; y: number }> {
  if (steps < 1) return [];
  const pts: Array<{ x: number; y: number }> = [];
  // Top edge: walk along the tread tops, stepping up at each riser.
  pts.push({ x: 0, y: -dropBelowFirst });
  for (let i = 0; i < steps; i++) {
    const x0 = i * treadDepth;
    const x1 = x0 + treadDepth;
    const yTop = (i + 1) * riserHeight;
    pts.push({ x: x0, y: yTop });
    pts.push({ x: x1, y: yTop });
  }
  // Right edge: drop from final tread top to floor (with stringer thickness offset).
  pts.push({ x: steps * treadDepth, y: 0 });
  // Bottom edge: walk back along the underside, parallel to the slope but offset by thickness.
  const slope = (steps * riserHeight) / (steps * treadDepth);
  const dxOff = thickness * slope / Math.hypot(1, slope);
  const dyOff = -thickness / Math.hypot(1, slope);
  pts.push({ x: steps * treadDepth - dxOff, y: 0 - dyOff });
  pts.push({ x: 0 - dxOff, y: -dropBelowFirst - dyOff });
  return pts;
}

export function computeStair(s: Stair): StairFootprint {
  const orient = ((s.orientation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(orient);
  const sin = Math.sin(orient);
  const local = (p: Point2D): Point2D => ({
    x: s.position.x + p.x * cos - p.y * sin,
    y: s.position.y + p.x * sin + p.y * cos,
  });

  if (s.kind === 'straight') {
    const treads: TreadGeometry[] = [];
    const railLeft: Array<{ p: Point2D; z: number }> = [];
    const railRight: Array<{ p: Point2D; z: number }> = [];
    for (let i = 0; i < s.steps; i++) {
      const x0 = i * s.treadDepth;
      const x1 = x0 + s.treadDepth;
      const poly = [
        local({ x: x0, y: 0 }),
        local({ x: x1, y: 0 }),
        local({ x: x1, y: s.width }),
        local({ x: x0, y: s.width }),
      ];
      const z = (i + 1) * s.riserHeight;
      treads.push({ polygon: poly, index: i + 1, topZ: z });
      railLeft.push({ p: poly[0]!, z });
      railRight.push({ p: poly[3]!, z });
    }
    const totalRun = s.steps * s.treadDepth;
    const env = [
      local({ x: 0, y: 0 }),
      local({ x: totalRun, y: 0 }),
      local({ x: totalRun, y: s.width }),
      local({ x: 0, y: s.width }),
    ];
    return {
      treads,
      totalRun,
      totalRise: s.steps * s.riserHeight,
      envelope: env,
      railPath: { left: railLeft, right: railRight },
    };
  }

  if (s.kind === 'U') {
    return computeUStair(s, local);
  }
  if (s.kind === 'spiral') {
    return computeSpiralStair(s, local);
  }
  // Fall through to L below.

  // L-stair: split steps in half, landing at the elbow.
  const half = Math.max(1, Math.floor(s.steps / 2));
  const second = s.steps - half;
  const turnSign = s.turn === 'left' ? -1 : 1;
  const treads: TreadGeometry[] = [];

  for (let i = 0; i < half; i++) {
    const x0 = i * s.treadDepth;
    const x1 = x0 + s.treadDepth;
    treads.push({
      polygon: [
        local({ x: x0, y: 0 }),
        local({ x: x1, y: 0 }),
        local({ x: x1, y: s.width }),
        local({ x: x0, y: s.width }),
      ],
      index: i + 1,
      topZ: (i + 1) * s.riserHeight,
    });
  }
  // landing
  const landingX = half * s.treadDepth;
  const landingPoly = [
    local({ x: landingX, y: 0 }),
    local({ x: landingX + s.width, y: 0 }),
    local({ x: landingX + s.width, y: s.width }),
    local({ x: landingX, y: s.width }),
  ];
  // second flight rotates 90° (turnSign)
  for (let i = 0; i < second; i++) {
    const baseX = landingX + s.width;
    const yOffset = turnSign * (i * s.treadDepth);
    const yEnd = turnSign * ((i + 1) * s.treadDepth);
    const ys = Math.min(yOffset, yEnd);
    const ye = Math.max(yOffset, yEnd);
    treads.push({
      polygon: [
        local({ x: baseX, y: ys }),
        local({ x: baseX + s.width, y: ys }),
        local({ x: baseX + s.width, y: ye }),
        local({ x: baseX, y: ye }),
      ],
      index: half + i + 1,
      topZ: (half + i + 1) * s.riserHeight,
    });
  }
  const env = [
    local({ x: 0, y: 0 }),
    local({ x: landingX + s.width, y: 0 }),
    local({ x: landingX + s.width, y: turnSign * second * s.treadDepth }),
    local({ x: landingX, y: turnSign * second * s.treadDepth }),
    local({ x: landingX, y: s.width }),
    local({ x: 0, y: s.width }),
  ];
  // Sorted-by-elevation railing path that walks the outside of the L:
  // first flight back-corner, then around the landing, then second-flight back-corner.
  const railLeft: Array<{ p: Point2D; z: number }> = [];
  const railRight: Array<{ p: Point2D; z: number }> = [];
  for (let i = 0; i < half; i++) {
    const t = treads[i]!;
    railLeft.push({ p: t.polygon[0]!, z: t.topZ });
    railRight.push({ p: t.polygon[3]!, z: t.topZ });
  }
  // Landing miter — outside corner depends on turn direction.
  const landingZ = half * s.riserHeight;
  if (turnSign > 0) {
    railLeft.push({ p: landingPoly[3]!, z: landingZ });
    railRight.push({ p: landingPoly[2]!, z: landingZ });
  } else {
    railLeft.push({ p: landingPoly[0]!, z: landingZ });
    railRight.push({ p: landingPoly[1]!, z: landingZ });
  }
  for (let i = half; i < treads.length; i++) {
    const t = treads[i]!;
    const [left, right] = stairTreadFront(s, t);
    railLeft.push({ p: left, z: t.topZ });
    railRight.push({ p: right, z: t.topZ });
  }
  return {
    treads: [
      ...treads,
      { polygon: landingPoly, index: half, topZ: half * s.riserHeight, isLanding: true },
    ],
    totalRun: landingX + s.width + second * s.treadDepth,
    totalRise: s.steps * s.riserHeight,
    envelope: env,
    railPath: { left: railLeft, right: railRight },
  };
}

/**
 * U-shape: two parallel flights with a 180° landing between them. Both
 * flights run in the +x direction in local space; the second flight is
 * offset by `width` perpendicular to the first.
 */
function computeUStair(
  s: Stair,
  local: (p: Point2D) => Point2D
): StairFootprint {
  const half = Math.max(1, Math.floor(s.steps / 2));
  const second = s.steps - half;
  const treads: TreadGeometry[] = [];
  const railLeft: Array<{ p: Point2D; z: number }> = [];
  const railRight: Array<{ p: Point2D; z: number }> = [];
  for (let i = 0; i < half; i++) {
    const x0 = i * s.treadDepth;
    const x1 = x0 + s.treadDepth;
    const poly = [
      local({ x: x0, y: 0 }),
      local({ x: x1, y: 0 }),
      local({ x: x1, y: s.width }),
      local({ x: x0, y: s.width }),
    ];
    const z = (i + 1) * s.riserHeight;
    treads.push({ polygon: poly, index: i + 1, topZ: z });
    railLeft.push({ p: poly[0]!, z });
    railRight.push({ p: poly[3]!, z });
  }
  const landingX = half * s.treadDepth;
  const landingPoly = [
    local({ x: landingX, y: 0 }),
    local({ x: landingX + s.width, y: 0 }),
    local({ x: landingX + s.width, y: 2 * s.width }),
    local({ x: landingX, y: 2 * s.width }),
  ];
  const landingZ = half * s.riserHeight;
  railLeft.push({ p: landingPoly[3]!, z: landingZ });
  railRight.push({ p: landingPoly[0]!, z: landingZ });

  for (let i = 0; i < second; i++) {
    const x1 = landingX - i * s.treadDepth;
    const x0 = x1 - s.treadDepth;
    const poly = [
      local({ x: x0, y: s.width }),
      local({ x: x1, y: s.width }),
      local({ x: x1, y: 2 * s.width }),
      local({ x: x0, y: 2 * s.width }),
    ];
    const z = (half + i + 1) * s.riserHeight;
    treads.push({ polygon: poly, index: half + i + 1, topZ: z });
    railLeft.push({ p: poly[1]!, z });
    railRight.push({ p: poly[2]!, z });
  }
  treads.push({ polygon: landingPoly, index: half, topZ: landingZ, isLanding: true });
  const env = [
    local({ x: 0, y: 0 }),
    local({ x: landingX + s.width, y: 0 }),
    local({ x: landingX + s.width, y: 2 * s.width }),
    local({ x: 0, y: 2 * s.width }),
  ];
  return {
    treads,
    totalRun: landingX + s.width,
    totalRise: s.steps * s.riserHeight,
    envelope: env,
    railPath: { left: railLeft, right: railRight },
  };
}

/**
 * Spiral stairs: treads sweep around a central axis at `centerRadius` from
 * the inner edge to `centerRadius + width`. Each tread is a wedge sector
 * spanning `treadAngleDeg` degrees.
 */
function computeSpiralStair(
  s: Stair,
  local: (p: Point2D) => Point2D
): StairFootprint {
  const treads: TreadGeometry[] = [];
  const railLeft: Array<{ p: Point2D; z: number }> = [];
  const railRight: Array<{ p: Point2D; z: number }> = [];
  const r0 = s.centerRadius ?? 200;
  const r1 = r0 + s.width;
  const sweep = ((s.treadAngleDeg ?? 30) * Math.PI) / 180;
  for (let i = 0; i < s.steps; i++) {
    const a0 = i * sweep;
    const a1 = a0 + sweep;
    const corners = [
      local({ x: r0 * Math.cos(a0), y: r0 * Math.sin(a0) }),
      local({ x: r1 * Math.cos(a0), y: r1 * Math.sin(a0) }),
      local({ x: r1 * Math.cos(a1), y: r1 * Math.sin(a1) }),
      local({ x: r0 * Math.cos(a1), y: r0 * Math.sin(a1) }),
    ];
    const z = (i + 1) * s.riserHeight;
    treads.push({ polygon: corners, index: i + 1, topZ: z });
    railLeft.push({ p: corners[0]!, z });
    railRight.push({ p: corners[1]!, z });
  }
  const env = treads.flatMap((t) => t.polygon);
  return {
    treads,
    totalRun: r1 * 2,
    totalRise: s.steps * s.riserHeight,
    envelope: env,
    railPath: { left: railLeft, right: railRight },
  };
}
