import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { readLaminateSwatch } from './lamnaplus-cutlist.service.js';

export const FloorLaminateAppearanceSchema = z.object({
  roughness: z.number().min(0).max(1),
  clearcoat: z.number().min(0).max(1).optional(),
});

export type FloorLaminateAppearance = z.infer<typeof FloorLaminateAppearanceSchema>;
export const ConnectedFloorFinishesSchema = z.record(z.object({
  id: z.number().int().positive(),
  appearance: FloorLaminateAppearanceSchema.optional(),
}));

// The job stores content hashes. A retry must use the same uploaded photographs.
export function renderSwatchPath(file: string) {
  if (!/^[a-f0-9]{64}\.(png|jpg|webp)$/.test(file)) throw new Error('Invalid render swatch identifier');
  return path.resolve(env.UPLOAD_DIR, '.render-swatches', file);
}

export class PinnedCataloguePhotoError extends Error {}

export async function verifyPinnedCataloguePhotos(files: Record<string, unknown>) {
  for (const file of new Set(Object.values(files))) {
    if (typeof file !== 'string') {
      throw new PinnedCataloguePhotoError('A frozen catalogue photo has an invalid identifier. Queue a new render.');
    }
    let bytes: Buffer;
    try {
      bytes = await fs.readFile(renderSwatchPath(file));
    } catch {
      throw new PinnedCataloguePhotoError('A frozen catalogue photo cannot be read. Restore it or queue a new render.');
    }
    if (createHash('sha256').update(bytes).digest('hex') !== file.slice(0, 64)) {
      throw new PinnedCataloguePhotoError('A frozen catalogue photo has changed. Restore it or queue a new render.');
    }
  }
}

export function renderTextureId(bytes: Buffer, ext: 'png' | 'jpg' | 'webp') {
  return createHash('sha256').update(bytes).digest('hex') + '.' + ext;
}

export function swatchExtension(type: string) {
  return type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
}

async function cachedTextureMatches(file: string, bytes: Buffer) {
  try {
    return (await fs.readFile(file)).equals(bytes);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export async function storeRenderTexture(bytes: Buffer, ext: 'png' | 'jpg' | 'webp') {
  const file = renderTextureId(bytes, ext);
  const dest = renderSwatchPath(file);
  if (await cachedTextureMatches(dest, bytes)) return file;
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const temp = dest + '.' + randomUUID();
  try {
    await fs.writeFile(temp, bytes);
    try {
      await fs.rename(temp, dest);
    } catch (error) {
      // Another request may have published the same swatch while this one was writing.
      if (!await cachedTextureMatches(dest, bytes).catch(() => false)) throw error;
    }
  } finally {
    await fs.rm(temp, { force: true });
  }
  return file;
}

export async function snapshotRenderSwatches(token: string, ids: number[]) {
  const files: Record<string, string> = {};
  const unique = [...new Set(ids)];
  for (let start = 0; start < unique.length; start += 4) {
    await Promise.all(unique.slice(start, start + 4).map(async id => {
      try {
        const { bytes, type } = await readLaminateSwatch(token, id, 'render');
        files[id] = await storeRenderTexture(bytes, swatchExtension(type));
      } catch {
        logger.warn({ laminateMasterId: id }, 'Catalogue image unavailable for render');
      }
    }));
  }
  return files;
}
