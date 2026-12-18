import fs from 'node:fs/promises';
import { z } from 'zod';
import { prisma } from '../db.js';
import { findCabinetSurfaceMap, laminateSurfaceMapKey } from '../lib/cabinetSurfaceMap.js';
import { findMaterialAlbedoUrl, fsPathFromUploadUrl } from '../lib/materialAlbedo.js';
import { renderSwatchPath, storeRenderTexture } from './render-catalogue-swatches.js';
import type { BlenderScene } from './blender-renderer.js';

const png = z.string().regex(/^[a-f0-9]{64}\.png$/);
const mapFiles = z.object({
  albedo: z.string().regex(/^[a-f0-9]{64}\.(png|jpg)$/).optional(),
  roughness: png.optional(),
  normal: png.optional(),
});
const cabinetFiles = mapFiles.extend({ metalness: png.optional() });
export const CabinetMapSnapshotSchema = z.record(cabinetFiles);
export type CabinetMapSnapshot = z.infer<typeof CabinetMapSnapshotSchema>;
export type CabinetMapIdentityVersion = 1 | 2;
export class CabinetMaterialBindingError extends Error {}

export function cabinetMaterialMapKey(name: string | undefined, id: string | undefined, version?: CabinetMapIdentityVersion) {
  if (!version) return name;
  if (id) return `id:${id}`;
  return name && `name:${name}`;
}
export const LaminateMapSnapshotSchema = z.record(z.string().regex(/^[1-9]\d*$/), mapFiles.omit({ albedo: true }));
export type LaminateMapSnapshot = z.infer<typeof LaminateMapSnapshotSchema>;
export const LaminateMapCoverageSchema = z.enum(['assigned-surfaces-v1', 'assigned-surfaces-v2']);
export type LaminateMapCoverage = z.infer<typeof LaminateMapCoverageSchema>;
export const LaminateMapRecoveredIdsSchema = z.array(z.number().int().positive());
// An empty entry freezes the absence of maps for that worktop material.
export const WorktopMapSnapshotSchema = z.record(mapFiles.extend({ materialName: z.string().optional() }));
export type WorktopMapSnapshot = z.infer<typeof WorktopMapSnapshotSchema>;

async function capture(path: string | null | undefined) {
  if (!path) return undefined;
  const bytes = await fs.readFile(path).catch(error => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  return bytes && storeRenderTexture(bytes, path.endsWith('.png') ? 'png' : 'jpg');
}

export async function snapshotWorktopMaps(orgId: string, worktops: BlenderScene['rooms'][number]['worktops']): Promise<WorktopMapSnapshot> {
  const ids = [...new Set((worktops ?? []).flatMap(top => top.materialId ? [top.materialId] : []))];
  if (!ids.length) return {};
  const materials = await prisma.material.findMany({ where: { orgId, id: { in: ids } }, select: { id: true, name: true } });
  const result: WorktopMapSnapshot = Object.fromEntries(ids.map(id => [id, {}]));
  for (const { id, name } of materials) {
    const [roughnessFile, normalFile] = await Promise.all([
      findCabinetSurfaceMap(orgId, id, 'roughness'),
      findCabinetSurfaceMap(orgId, id, 'normal'),
    ]);
    const colorUrl = await findMaterialAlbedoUrl(orgId, id);
    const [albedo, roughness, normal] = await Promise.all([
      capture(colorUrl && fsPathFromUploadUrl(colorUrl)), capture(roughnessFile?.file), capture(normalFile?.file),
    ]);
    result[id] = { materialName: name,
      ...(albedo && { albedo }), ...(roughness && { roughness }), ...(normal && { normal }),
    };
  }
  return result;
}

export async function snapshotLaminateMaps(orgId: string, parts: BlenderScene['rooms'][number]['modules'], photos: Record<string, string>,
  additionalIds: number[] = []): Promise<LaminateMapSnapshot> {
  const ids = new Set(additionalIds);
  for (const part of parts) {
    if (part.laminateMasterId !== undefined) ids.add(part.laminateMasterId);
    if (part.innerFace?.id !== undefined) ids.add(part.innerFace.id);
  }
  const result: LaminateMapSnapshot = {};
  for (const id of ids) {
    const photo = photos[id];
    if (!photo) continue;
    const key = laminateSurfaceMapKey(id, photo);
    const [roughness, normal] = await Promise.all((['roughness', 'normal'] as const).map(async kind =>
      capture((await findCabinetSurfaceMap(orgId, key, kind))?.file)));
    if (roughness || normal) result[id] = { roughness, normal };
  }
  return result;
}

export async function snapshotCabinetMaps(orgId: string, parts: BlenderScene['rooms'][number]['modules'], version?: CabinetMapIdentityVersion): Promise<CabinetMapSnapshot> {
  const names = new Set<string>();
  const ids = new Set<string>();
  const collect = (name: string | undefined, id: string | undefined) => {
    if (id) ids.add(id);
    else if (name) names.add(name);
  };
  for (const part of parts) {
    if (!part.cabinetFront && !part.localMaterialId) continue;
    if (part.laminateMasterId === undefined) collect(part.materialName, part.localMaterialId);
    if (part.innerFace && part.innerFace.id === undefined) collect(part.innerFace.name, part.innerFace.localMaterialId);
  }
  if (!names.size && !ids.size) return {};
  const materials = await prisma.material.findMany({ where: { orgId, OR: [{ name: { in: [...names] } }, { id: { in: [...ids] } }] },
    select: { id: true, name: true }, orderBy: { id: 'asc' } });
  const byId = new Map(materials.map(material => [material.id, material]));
  const bindings = new Map<string, string>();
  for (const id of ids) {
    if (!byId.has(id)) throw new CabinetMaterialBindingError('A selected cabinet finish is unavailable. Choose a finish again.');
    bindings.set(cabinetMaterialMapKey(undefined, id, 1)!, id);
  }
  for (const name of names) {
    const matches = materials.filter(material => material.name === name);
    if (matches.length > 1) throw new CabinetMaterialBindingError(`Multiple cabinet finishes are named “${name}”. Select the intended swatch in Materials.`);
    if (matches[0]) bindings.set(cabinetMaterialMapKey(name, undefined, version)!, matches[0].id);
  }
  const result = new Map<string, z.infer<typeof cabinetFiles>>();
  for (const [key, id] of bindings) {
    const [colorUrl, roughnessFile, normalFile, metalnessFile] = await Promise.all([findMaterialAlbedoUrl(orgId, id),
      findCabinetSurfaceMap(orgId, id, 'roughness'), findCabinetSurfaceMap(orgId, id, 'normal'),
      findCabinetSurfaceMap(orgId, id, 'metalness')]);
    const [albedo, roughness, normal, metalness] = await Promise.all([capture(colorUrl && fsPathFromUploadUrl(colorUrl)),
      capture(roughnessFile?.file), capture(normalFile?.file), capture(metalnessFile?.file)]);
    if (albedo || roughness || normal || metalness) result.set(key, {
      ...(albedo && { albedo }), ...(roughness && { roughness }), ...(normal && { normal }), ...(metalness && { metalness }),
    });
  }
  return Object.fromEntries(result);
}

export async function verifyPinnedCabinetMaps(snapshot: CabinetMapSnapshot, surface = 'cabinet') {
  const files = new Set(Object.values(snapshot).flatMap(m => [m.albedo, m.roughness, m.normal, m.metalness].filter((file): file is string => !!file)));
  for (const file of files) {
    try { await fs.access(renderSwatchPath(file)); }
    catch { throw new Error(`A frozen ${surface} texture is missing from render storage. Restore it or queue a new render.`); }
  }
}
