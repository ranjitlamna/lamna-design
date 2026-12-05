import type { SweepSolid } from '@lamna/types';
import { resolveBoundSweep, type BoundSweepContext } from './boundSweep.js';
import { latheSolid, resolveSweepProfile, sweepProfile, type SweepMeshData } from './sweep.js';
import { colorForMaterialName, stockSurface } from './materialAppearance.js';

export const SWEEP_FINISH_OPTIONS = ['White Laminate', 'Black Laminate', 'Stainless Steel'] as const;

export function sweepFinishAppearance(materialId?: string): { color: string; roughness: number; metalness?: number } {
  const name = materialId?.trim().toLowerCase() ?? '';
  const stock = stockSurface(name);
  if (stock?.metalness || /^#[0-9a-f]{6}$/.test(name) || SWEEP_FINISH_OPTIONS.some(option => option.toLowerCase() === name)) {
    return { color: colorForMaterialName(name), roughness: stock?.roughness ?? .52, metalness: stock?.metalness ?? 0 };
  }
  return { color: '#c4a574', roughness: .75 };
}

/** Editor world axes, in mm. Bake the saved plan transform once for both renderers. */
export function renderSweepMesh(source: SweepSolid, context: BoundSweepContext): SweepMeshData | null {
  if (source.hidden) return null;
  const sweep = resolveBoundSweep(source, context);
  const profile = resolveSweepProfile(sweep.profileId, sweep.customProfile ?? null, sweep.profileSizeMm ?? 40);
  const x = sweep.offsetX ?? 0, z = sweep.offsetY ?? 0, y = sweep.elevation ?? 0;
  const mesh = sweep.mode === 'lathe' && sweep.latheCenter
    ? latheSolid(profile, { x: sweep.latheCenter.x + x, y, z: sweep.latheCenter.y + z }, sweep.latheSegments ?? 32)
    : sweepProfile(profile, sweep.path.map((point, i) => ({
      x: point.x + x, y: sweep.pathElevations?.[i] ?? y, z: point.y + z,
    })), { closedPath: sweep.closedPath === true, capEnds: sweep.closedPath !== true });
  if (!mesh.indices.length) return null;
  if (sweep.rotationDeg) {
    const radians = sweep.rotationDeg * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    for (const vectors of [mesh.positions, mesh.normals]) {
      for (let i = 0; i < vectors.length; i += 3) {
        const u = vectors[i]!, v = vectors[i + 2]!;
        vectors[i] = u * cos + v * sin;
        vectors[i + 2] = -u * sin + v * cos;
      }
    }
  }
  return mesh;
}
