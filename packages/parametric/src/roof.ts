import type { Point2D, Roof } from '@lamna/types';

/**
 * Roof geometry generator. Returns one or more triangle planes covering
 * the footprint, plus eave + ridge polylines for an optional 2D plan
 * outline. Geometry is produced in plan-mm; the caller scales to metres.
 *
 * Coverage:
 * - `flat`: single horizontal slab at `eaveHeight`.
 * - `shed`: single sloped plane around `ridgeDirection`.
 * - `gable`: two sloped planes meeting at a ridge running along the
 *   longer footprint axis.
 * - `hip`: four sloped planes meeting at a ridge (or apex for square).
 *
 * For complex footprints we use the AABB as the working rectangle and
 * note the simplification in `simplified: true`. Real polygon hip/gable
 * solving is a follow-up.
 */

export interface RoofPlane {
  /** Three vertices in CCW order, plan-mm + elevation in mm. */
  vertices: Array<{ x: number; y: number; z: number }>;
}

export interface RoofGeometry {
  planes: RoofPlane[];
  /** Plan-mm polyline of the eave edge (closed loop). */
  eave: Point2D[];
  /** Plan-mm polyline(s) of the ridge. May be empty for `flat`. */
  ridges: Point2D[][];
  /** True if the generator collapsed an irregular footprint to its AABB. */
  simplified: boolean;
}

export function buildRoof(roof: Roof): RoofGeometry {
  const fp = roof.footprint;
  if (fp.length < 3) {
    return { planes: [], eave: [], ridges: [], simplified: false };
  }
  const overhang = roof.overhang ?? 0;
  // Apply overhang by inflating the AABB outwards.
  const bb = aabb(fp);
  const eaveRect: Point2D[] = [
    { x: bb.minX - overhang, y: bb.minY - overhang },
    { x: bb.maxX + overhang, y: bb.minY - overhang },
    { x: bb.maxX + overhang, y: bb.maxY + overhang },
    { x: bb.minX - overhang, y: bb.maxY + overhang },
  ];
  const eaveZ = roof.eaveHeight;
  const isAabb = isRectangleAxisAligned(fp);
  const simplified = !isAabb;

  if (roof.kind === 'flat') {
    return {
      planes: [
        {
          vertices: [
            { x: eaveRect[0]!.x, y: eaveRect[0]!.y, z: eaveZ },
            { x: eaveRect[1]!.x, y: eaveRect[1]!.y, z: eaveZ },
            { x: eaveRect[2]!.x, y: eaveRect[2]!.y, z: eaveZ },
            { x: eaveRect[3]!.x, y: eaveRect[3]!.y, z: eaveZ },
          ],
        },
      ],
      eave: eaveRect,
      ridges: [],
      simplified,
    };
  }

  const w = bb.maxX - bb.minX + overhang * 2;
  const h = bb.maxY - bb.minY + overhang * 2;
  const pitchRad = ((roof.pitchDeg ?? 25) * Math.PI) / 180;

  if (roof.kind === 'shed') {
    // Slope upward in +y by default; rotate via ridgeDirection.
    const rise = h * Math.tan(pitchRad);
    const ridgeZ = eaveZ + rise;
    const verts = [
      { x: eaveRect[0]!.x, y: eaveRect[0]!.y, z: eaveZ },
      { x: eaveRect[1]!.x, y: eaveRect[1]!.y, z: eaveZ },
      { x: eaveRect[2]!.x, y: eaveRect[2]!.y, z: ridgeZ },
      { x: eaveRect[3]!.x, y: eaveRect[3]!.y, z: ridgeZ },
    ];
    return {
      planes: [{ vertices: verts }],
      eave: eaveRect,
      ridges: [
        [
          { x: eaveRect[3]!.x, y: eaveRect[3]!.y },
          { x: eaveRect[2]!.x, y: eaveRect[2]!.y },
        ],
      ],
      simplified,
    };
  }

  if (roof.kind === 'gable') {
    // Ridge runs along the longer side at the centre.
    const longAxisX = w >= h;
    const rise = (Math.min(w, h) / 2) * Math.tan(pitchRad);
    const ridgeZ = eaveZ + rise;
    if (longAxisX) {
      const midY = (bb.minY + bb.maxY) / 2;
      const ridgeStart = { x: eaveRect[0]!.x, y: midY };
      const ridgeEnd = { x: eaveRect[1]!.x, y: midY };
      const south: RoofPlane = {
        vertices: [
          { x: eaveRect[0]!.x, y: eaveRect[0]!.y, z: eaveZ },
          { x: eaveRect[1]!.x, y: eaveRect[1]!.y, z: eaveZ },
          { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
          { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
        ],
      };
      const north: RoofPlane = {
        vertices: [
          { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
          { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
          { x: eaveRect[2]!.x, y: eaveRect[2]!.y, z: eaveZ },
          { x: eaveRect[3]!.x, y: eaveRect[3]!.y, z: eaveZ },
        ],
      };
      return { planes: [south, north], eave: eaveRect, ridges: [[ridgeStart, ridgeEnd]], simplified };
    }
    const midX = (bb.minX + bb.maxX) / 2;
    const ridgeStart = { x: midX, y: eaveRect[0]!.y };
    const ridgeEnd = { x: midX, y: eaveRect[3]!.y };
    const east: RoofPlane = {
      vertices: [
        { x: eaveRect[1]!.x, y: eaveRect[1]!.y, z: eaveZ },
        { x: eaveRect[2]!.x, y: eaveRect[2]!.y, z: eaveZ },
        { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
        { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
      ],
    };
    const west: RoofPlane = {
      vertices: [
        { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
        { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
        { x: eaveRect[3]!.x, y: eaveRect[3]!.y, z: eaveZ },
        { x: eaveRect[0]!.x, y: eaveRect[0]!.y, z: eaveZ },
      ],
    };
    return { planes: [east, west], eave: eaveRect, ridges: [[ridgeStart, ridgeEnd]], simplified };
  }

  // Hip: four trapezoidal/triangular planes meeting along a ridge or apex.
  const ridgeRise = (Math.min(w, h) / 2) * Math.tan(pitchRad);
  const ridgeZ = eaveZ + ridgeRise;
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  // Ridge length is the difference of the two AABB dimensions.
  const ridgeLen = Math.abs(w - h) / 2;
  const ridgeAlongX = w >= h;
  const ridgeStart = ridgeAlongX
    ? { x: cx - ridgeLen, y: cy }
    : { x: cx, y: cy - ridgeLen };
  const ridgeEnd = ridgeAlongX
    ? { x: cx + ridgeLen, y: cy }
    : { x: cx, y: cy + ridgeLen };
  const south: RoofPlane = {
    vertices: [
      { x: eaveRect[0]!.x, y: eaveRect[0]!.y, z: eaveZ },
      { x: eaveRect[1]!.x, y: eaveRect[1]!.y, z: eaveZ },
      { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
      { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
    ],
  };
  const east: RoofPlane = {
    vertices: [
      { x: eaveRect[1]!.x, y: eaveRect[1]!.y, z: eaveZ },
      { x: eaveRect[2]!.x, y: eaveRect[2]!.y, z: eaveZ },
      { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
    ],
  };
  const north: RoofPlane = {
    vertices: [
      { x: eaveRect[2]!.x, y: eaveRect[2]!.y, z: eaveZ },
      { x: eaveRect[3]!.x, y: eaveRect[3]!.y, z: eaveZ },
      { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
      { x: ridgeEnd.x, y: ridgeEnd.y, z: ridgeZ },
    ],
  };
  const west: RoofPlane = {
    vertices: [
      { x: eaveRect[3]!.x, y: eaveRect[3]!.y, z: eaveZ },
      { x: eaveRect[0]!.x, y: eaveRect[0]!.y, z: eaveZ },
      { x: ridgeStart.x, y: ridgeStart.y, z: ridgeZ },
    ],
  };
  return {
    planes: [south, east, north, west],
    eave: eaveRect,
    ridges: ridgeLen > 0.1 ? [[ridgeStart, ridgeEnd]] : [],
    simplified,
  };
}

function aabb(poly: Point2D[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function isRectangleAxisAligned(poly: Point2D[]): boolean {
  if (poly.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % 4]!;
    if (Math.abs(a.x - b.x) > 1e-3 && Math.abs(a.y - b.y) > 1e-3) return false;
  }
  return true;
}
