import { promises as fs } from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';

export type AlbedoExt = 'jpg' | 'png';

export function sniffImageExt(buf: Buffer): AlbedoExt | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }
  return null;
}

export function materialAlbedoRel(orgId: string, materialId: string, ext: AlbedoExt): string {
  return path.join('materials', orgId, `${materialId}-albedo.${ext}`);
}

export function materialAlbedoFs(orgId: string, materialId: string, ext: AlbedoExt): string {
  return path.join(path.resolve(env.UPLOAD_DIR), materialAlbedoRel(orgId, materialId, ext));
}

export function materialAlbedoPublicUrl(orgId: string, materialId: string, ext: AlbedoExt): string {
  return `/uploads/materials/${orgId}/${materialId}-albedo.${ext}`;
}

export function fsPathFromUploadUrl(url: string): string | null {
  if (!url.startsWith('/uploads/')) return null;
  return path.join(path.resolve(env.UPLOAD_DIR), url.slice('/uploads/'.length));
}

/** First existing jpg/png albedo for this org material, else undefined. */
export async function findMaterialAlbedoUrl(orgId: string, materialId: string): Promise<string | undefined> {
  for (const ext of ['jpg', 'png'] as const) {
    try {
      await fs.access(materialAlbedoFs(orgId, materialId, ext));
      return materialAlbedoPublicUrl(orgId, materialId, ext);
    } catch {
      /* missing */
    }
  }
  return undefined;
}
