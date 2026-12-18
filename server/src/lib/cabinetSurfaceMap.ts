import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { env } from '../config/env.js';

export const LAMINATE_SURFACE_MAPS = ['roughness', 'normal'] as const;
export const CABINET_MAPS = [...LAMINATE_SURFACE_MAPS, 'metalness'] as const;
export type CabinetMap = (typeof CABINET_MAPS)[number];
const LAMINATE_MAP_PREFIX = 'laminate-master-';
export const laminateSurfaceMapKey = (id: number, photo: string) => `${LAMINATE_MAP_PREFIX}${id}-${photo}`;
const filename = (id: string, kind: CabinetMap) => `${id}-cabinet-${kind}.png`;
const isLaminateMap = (id: string) => id.startsWith(LAMINATE_MAP_PREFIX);
const diskPath = (orgId: string, id: string, kind: CabinetMap) =>
  path.resolve(env.UPLOAD_DIR, isLaminateMap(id) ? '.laminate-surface-maps' : 'materials', orgId, filename(id, kind));

export function validCabinetSurfaceMap(bytes: Buffer, kind: CabinetMap): boolean {
  if (bytes.length < 33 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return false;
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096) return false;
  if (kind === 'normal' && bytes[25] !== 2 && bytes[25] !== 6) return false;
  try {
    const image = PNG.sync.read(bytes);
    return image.width === width && image.height === height;
  } catch { return false; }
}

export async function findCabinetSurfaceMap(orgId: string, id: string, kind: CabinetMap) {
  const file = diskPath(orgId, id, kind);
  const info = await fs.stat(file).catch(() => undefined);
  if (!info?.isFile()) return undefined;
  return { file, url: isLaminateMap(id) ? undefined : `/uploads/materials/${orgId}/${filename(id, kind)}?v=${info.mtimeMs}` };
}

export async function saveCabinetSurfaceMap(orgId: string, id: string, kind: CabinetMap, bytes: Buffer) {
  const file = diskPath(orgId, id, kind), temp = file + '.' + randomUUID();
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    await fs.writeFile(temp, bytes);
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, { force: true }); }
}

export async function deleteCabinetSurfaceMap(orgId: string, id: string, kind: CabinetMap) {
  await fs.rm(diskPath(orgId, id, kind), { force: true });
}
