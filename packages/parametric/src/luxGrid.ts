import type { LightFixture, Point2D } from '@lamna/types';
import { architecturalHeadOutput, architecturalLightGeometry, architecturalLightTarget, fixtureBeamDegrees, rectangularLightFrame, recessedConeOptics, symmetricFixtureBeam } from './lighting.js';

/**
 * Cheap floor-plane lux estimator. For each fixture we add an inverse-square
 * contribution at every grid cell, attenuated by the cosine of the incident
 * angle and (optionally) the IES candela ratio at the same angle.
 *
 * This is not a rigorous photometric simulation, but it gives designers a
 * useful "where is it dark?" overlay in real-time.
 */

export interface LuxGrid {
  /** Lower-left corner of the grid in plan mm. */
  origin: Point2D;
  /** Cell size in mm. */
  cell: number;
  /** Number of cells along x and y. */
  cols: number;
  rows: number;
  /** Row-major lux values, length = cols * rows. */
  values: Float32Array;
  /** Max value observed (for shader normalisation). */
  max: number;
}

export interface LuxGridOptions {
  /** AABB to sample (mm). Defaults to bounding box of the fixtures + 1m pad. */
  bounds?: { minX: number; minY: number; maxX: number; maxY: number };
  /** Working plane height, mm above slab. Defaults to 800 mm (counter height). */
  planeZ?: number;
  /** Cell size, mm. Defaults to 200 mm. */
  cell?: number;
  /**
   * Optional sampler for fixtures that have an `iesUrl` or `iesPreset`.
   * Provided by the caller so this module stays free of fetch/atob plumbing.
   */
  candelaAt?: (fixture: LightFixture, angleDeg: number) => number;
}

interface LuxEmitter {
  fixture: LightFixture;
  source: LightFixture;
  area: boolean;
  aim?: Point2D & { z: number };
}

type Vec3 = readonly [number, number, number];

/** Clip the aperture to the hemisphere seen by the upward-facing work plane. */
function clipAperture(corners: Vec3[], planeZ: number): Vec3[] {
  return corners.flatMap((end, i) => {
    const start = corners[(i + corners.length - 1) % corners.length]!;
    const crosses = (start[2] > planeZ) !== (end[2] > planeZ);
    const t = crosses ? (planeZ - start[2]) / (end[2] - start[2]) : 0;
    const clip: Vec3 = [start[0] + t * (end[0] - start[0]), start[1] + t * (end[1] - start[1]), planeZ];
    if (end[2] > planeZ) return crosses ? [clip, end] : [end];
    return crosses ? [clip] : [];
  });
}

/** Project the aperture's solid angle onto the receiving plane. */
function projectedSolidAngle(vertices: Vec3[], x: number, y: number, z: number) {
  const rays = vertices.map(([px, py, pz]) => {
    const dx = px - x, dy = py - y, dz = pz - z;
    const length = Math.hypot(dx, dy, dz) || 1;
    return [dx / length, dy / length, dz / length] as const;
  });
  let integral = 0;
  for (let i = 0; i < rays.length; i++) {
    const [ax, ay, az] = rays[i]!;
    const [bx, by, bz] = rays[(i + 1) % rays.length]!;
    const crossZ = ax * by - ay * bx;
    const sine = Math.hypot(ay * bz - az * by, az * bx - ax * bz, crossZ);
    if (sine > 1e-12) integral += crossZ * Math.atan2(sine, ax * bx + ay * by + az * bz) / sine;
  }
  return Math.abs(integral) / 2;
}

// Eight-point Gauss-Legendre quadrature on [-1, 1].
const apertureQuadrature = [
  [-.9602898564975363, .1012285362903763], [-.7966664774136267, .2223810344533745],
  [-.5255324099163290, .3137066458778873], [-.1834346424956498, .3626837833783620],
  [ .1834346424956498, .3626837833783620], [ .5255324099163290, .3137066458778873],
  [ .7966664774136267, .2223810344533745], [ .9602898564975363, .1012285362903763],
] as const;

function integrateSlopes(from: number, to: number, integrand: (slope: number) => number) {
  if (to <= from) return 0;
  // Integrate over angles so close or grazing samples remain resolved.
  const middle = (to + from) / 2;
  const half = (to - from) / 2;
  let integral = 0;
  for (const [node, weight] of apertureQuadrature) {
    const slope = Math.tan(middle + node * half);
    integral += weight * (1 + slope * slope) * integrand(slope);
  }
  return integral * half;
}

/** Integrate the projected aperture with the normalized Cycles area-light falloff. */
function rectangularSpreadIntegral(
  halfSpread: number, minU: number, maxU: number, minV: number, maxV: number,
  widthVertical: number, heightVertical: number, normalVertical: number,
) {
  const limit = Math.tan(halfSpread);
  const normalization = 1 / (limit - halfSpread);
  // In distance-normalized aperture coordinates the emitting cone is a disk.
  const closestV = Math.max(minV, Math.min(0, maxV));
  if (Math.abs(closestV) >= limit) return 0;
  const limitU = Math.sqrt(limit * limit - closestV * closestV);
  const fromU = Math.atan(Math.max(minU, -limitU));
  const toU = Math.atan(Math.min(maxU, limitU));

  const integrateV = (u: number) => {
    const limitV = Math.sqrt(Math.max(0, limit * limit - u * u));
    let fromV = Math.max(minV, -limitV);
    let toV = Math.min(maxV, limitV);
    // Clip the aperture at the receiver horizon so both cosines are positive.
    const verticalAtZeroV = u * widthVertical - normalVertical;
    if (heightVertical > 0) fromV = Math.max(fromV, -verticalAtZeroV / heightVertical);
    else if (heightVertical < 0) toV = Math.min(toV, -verticalAtZeroV / heightVertical);
    else if (verticalAtZeroV <= 0) return 0;

    const fromAngle = Math.atan(fromV);
    const toAngle = Math.atan(toV);
    const integrand = (v: number) => {
      const distanceSquared = 1 + u * u + v * v;
      const falloff = Math.max(0, limit - Math.hypot(u, v)) * normalization;
      return falloff * (verticalAtZeroV + v * heightVertical) / (distanceSquared * distanceSquared);
    };
    return fromAngle < 0 && toAngle > 0
      ? integrateSlopes(fromAngle, 0, integrand) + integrateSlopes(0, toAngle, integrand)
      : integrateSlopes(fromAngle, toAngle, integrand);
  };
  return fromU < 0 && toU > 0
    ? integrateSlopes(fromU, 0, integrateV) + integrateSlopes(0, toU, integrateV)
    : integrateSlopes(fromU, toU, integrateV);
}

export function computeLuxGrid(
  fixtures: LightFixture[],
  opts: LuxGridOptions = {}
): LuxGrid {
  const cell = opts.cell ?? 200;
  const planeZ = opts.planeZ ?? 800;
  const bounds = opts.bounds ?? deriveBounds(fixtures);
  const cols = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / cell));
  const rows = Math.max(1, Math.ceil((bounds.maxY - bounds.minY) / cell));
  const values = new Float32Array(cols * rows);

  const emitters = fixtures.flatMap<LuxEmitter>(fixture => {
    if (fixture.on === false || fixture.hidden) return [];
    const aperture = fixture.rectangularEmitter;
    if (aperture) {
      const { widthAxis, heightAxis, normal } = rectangularLightFrame(aperture);
      const corners = ([[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] as const).map(([u, v]): Vec3 => [
        fixture.x + u * aperture.widthMm * widthAxis[0] + v * aperture.heightMm * heightAxis[0],
        fixture.y + u * aperture.widthMm * widthAxis[1] + v * aperture.heightMm * heightAxis[1],
        fixture.z + u * aperture.widthMm * widthAxis[2] + v * aperture.heightMm * heightAxis[2],
      ]);
      const vertices = clipAperture(corners, planeZ);
      const halfSpread = aperture.spreadDeg !== undefined && aperture.spreadDeg < 180
        ? aperture.spreadDeg * Math.PI / 360 : undefined;
      const luminance = (fixture.lumens ?? 1200) * 1_000_000 / (Math.PI * aperture.widthMm * aperture.heightMm);
      if (vertices.length >= 3) {
        for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
          const x = bounds.minX + (col + .5) * cell;
          const y = bounds.minY + (row + .5) * cell;
          const front = (x - fixture.x) * normal[0] + (y - fixture.y) * normal[1] + (planeZ - fixture.z) * normal[2];
          if (front <= 1e-7) continue;
          if (halfSpread === undefined) {
            values[row * cols + col]! += luminance * projectedSolidAngle(vertices, x, y, planeZ);
            continue;
          }
          // The aperture lies at normal distance front from this receiver.
          // Scale the two in-plane coordinates by that distance to integrate in angles.
          const dx = x - fixture.x, dy = y - fixture.y, dz = planeZ - fixture.z;
          const u = dx * widthAxis[0] + dy * widthAxis[1] + dz * widthAxis[2];
          const v = dx * heightAxis[0] + dy * heightAxis[1] + dz * heightAxis[2];
          values[row * cols + col]! += luminance * rectangularSpreadIntegral(
            halfSpread, (-aperture.widthMm / 2 - u) / front, (aperture.widthMm / 2 - u) / front,
            (-aperture.heightMm / 2 - v) / front, (aperture.heightMm / 2 - v) / front,
            widthAxis[2], heightAxis[2], normal[2],
          );
        }
      }
      return [];
    }
    const geometry = architecturalLightGeometry(fixture);
    if (!geometry) {
      const target = fixture.target;
      const aim = target && fixtureBeamDegrees(fixture) !== undefined ? {
        x: target.x - fixture.x, y: target.y - fixture.y, z: (target.z ?? 0) - fixture.z,
      } : undefined;
      return [{ fixture, source: fixture, area: false, aim }];
    }
    const points = geometry.area ? [-1, 0, 1].map(side => ({
      x: side * geometry.width / 3 * Math.cos(geometry.angle),
      y: side * geometry.width / 3 * Math.sin(geometry.angle),
    })) : geometry.points;
    return points.map((point, head) => {
      const target = architecturalLightTarget(fixture, head);
      const face = geometry.profileFace;
      const source = { ...fixture, x: fixture.x + point.x + (face?.center.x ?? 0), y: fixture.y + point.y + (face?.center.y ?? 0),
        z: fixture.z + (face?.center.z ?? -geometry.height) - (geometry.heads > 1 ? 46 : 0),
        lumens: (fixture.lumens ?? 800) / points.length * architecturalHeadOutput(fixture, head) };
      const aim = face?.normal ?? (!geometry.area && target ? {
        x: target.x - source.x, y: target.y - source.y, z: (target.z ?? 0) - source.z,
      } : undefined);
      return { fixture, source, area: geometry.area, aim };
    });
  });
  for (const { fixture, source: f, area, aim } of emitters) {
    const lumens = f.lumens ?? 800;
    // Convert lumens → peak candela. For a unit-cone with no IES profile
    // assume an ideal isotropic source over the beam's solid angle.
    const beam = ((f.beamDeg ?? 60) * Math.PI) / 180;
    const beamEdge = Math.cos(beam / 2);
    const manualCone = recessedConeOptics(fixture);
    const fade = manualCone ? .25 : (fixture.beamEdgeSoftness ?? 36) / 100;
    const distribution = fixture.iesUrl || fixture.iesPreset ? opts.candelaAt : undefined;
    const solid = 2 * Math.PI * (1 - beamEdge) * (fixture.style && !distribution ? 1 - fade / 2 : 1);
    const symmetric = symmetricFixtureBeam(fixture);
    // Unhoused pendants and unsized recessed bulbs use the native point-light model.
    const point = !fixture.style && (fixture.kind === 'pendant' || fixture.kind === 'recessed') &&
      fixtureBeamDegrees(fixture) === undefined;
    const peakCandela = lumens / (area ? Math.PI : point ? 4 * Math.PI
      : manualCone?.solidAngle ?? symmetric?.solidAngle ?? Math.max(0.05, solid));
    const aimedLength = aim ? Math.hypot(aim.x, aim.y, aim.z) : 0;
    for (let r = 0; r < rows; r++) {
      const py = bounds.minY + (r + 0.5) * cell;
      for (let c = 0; c < cols; c++) {
        const px = bounds.minX + (c + 0.5) * cell;
        const dx = px - f.x;
        const dy = py - f.y;
        const dz = planeZ - (f.z ?? 2400);
        const dist2 = dx * dx + dy * dy + dz * dz;
        if (dist2 < 1) continue;
        const dist = Math.sqrt(dist2);
        const cosTheta = -dz / dist; // light pointing down → negative dz
        if (cosTheta <= 0) continue;
        const polar = aim && aimedLength ? (dx * aim.x + dy * aim.y + dz * aim.z) / (dist * aimedLength) : cosTheta;
        const angle = Math.acos(Math.min(1, Math.max(-1, polar))) * (180 / Math.PI);
        const cone = Math.max(0, Math.min(1, (polar - beamEdge) / Math.max(1e-8, (1 - beamEdge) * fade)));
        const ratio = area ? Math.max(0, polar) : point ? 1
          : distribution ? distribution(fixture, angle) : symmetric ? Math.max(0, polar) ** symmetric.exponent
          : fixture.style || manualCone ? cone * cone * (3 - 2 * cone) : Math.max(0, polar);
        const I = peakCandela * ratio;
        const lux = (I * cosTheta) / (dist2 / 1_000_000); // dist in m
        values[r * cols + c]! += lux;
      }
    }
  }
  let max = 0;
  for (let i = 0; i < values.length; i++) if (values[i]! > max) max = values[i]!;
  return {
    origin: { x: bounds.minX, y: bounds.minY },
    cell,
    cols,
    rows,
    values,
    max,
  };
}

function deriveBounds(fixtures: LightFixture[]) {
  if (fixtures.length === 0) return { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of fixtures) {
    if (f.x < minX) minX = f.x;
    if (f.y < minY) minY = f.y;
    if (f.x > maxX) maxX = f.x;
    if (f.y > maxY) maxY = f.y;
  }
  const pad = 2000;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}
