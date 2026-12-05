import type { LightFixture, Point2D } from '@lamna/types';
import { architecturalHeadOutput, architecturalLightGeometry, architecturalLightTarget, fixtureBeamDegrees, recessedConeOptics, symmetricFixtureBeam } from './lighting.js';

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
   * Optional IES profile sampler keyed by `iesUrl`/`iesPreset`. Provided by
   * the caller so this module stays free of fetch/atob plumbing.
   */
  candelaAt?: (fixture: LightFixture, angleDeg: number) => number;
}

interface LuxEmitter {
  fixture: LightFixture;
  source: LightFixture;
  area: boolean;
  aim?: Point2D & { z: number };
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
    const distribution = !manualCone && (!fixture.style || fixture.iesUrl || fixture.iesPreset) ? opts.candelaAt : undefined;
    const solid = 2 * Math.PI * (1 - beamEdge) * (fixture.style && !distribution ? 1 - fade / 2 : 1);
    const symmetric = symmetricFixtureBeam(fixture);
    const peakCandela = lumens / (area ? Math.PI : manualCone?.solidAngle ?? symmetric?.solidAngle ?? Math.max(0.05, solid));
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
        const ratio = area ? Math.max(0, polar) : distribution ? distribution(fixture, angle) : symmetric ? Math.max(0, polar) ** symmetric.exponent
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
