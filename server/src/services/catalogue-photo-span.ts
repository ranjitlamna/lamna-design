import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../config/env.js';

export const CataloguePhotoIdSchema = z.string().regex(/^[a-f0-9]{64}\.(png|jpg|webp)$/);
const dimensionMm = z.number().min(1).max(100000);
export const CataloguePhotoSpanSchema = z.tuple([dimensionMm, dimensionMm]);
export const CataloguePhotoSpanSnapshotSchema = z.record(CataloguePhotoIdSchema, CataloguePhotoSpanSchema);
type PhotoSpan = readonly [number, number];

// Span of the clean photograph, not the nominal dimensions of the product.
// Fine Touch Fullsheet 2025, p.49, design 701 (SF): registered against
// the 1200 x 2400 mm layout; the rendition includes ~2% more on each axis.
const celticOakSpan = [1225, 2443] as const;
const registered = new Map<string, PhotoSpan>([
  ['3048a946ff690d5d0529e51734098e0d987ad3f8c3bb396e284a563f4353cc2d.webp', celticOakSpan],
  ['c8e29fcb850723b8d6a4f4004ebd2e262fbedcd6f3b499b2bdfc738c0a5c9ee2.jpg', celticOakSpan],
  // Merino 14540 SF, IBO ECUHDVPNXR. The cropped swatch shows the advertised
  // 4 × 8 ft sheet. Register the served rendition by its bytes.
  ['0c369dcf1e4cb2993f917f1a0af98a4936c92007c436aecddb82e746440156f5.webp', [1219.2, 2438.4]],
]);

export function cataloguePhotoSpanMm(snapshotFile: string) {
  return registered.get(snapshotFile);
}

export function servedPhotoSpanMm(bytes: Buffer, type: string) {
  const ext = type === 'image/webp' ? 'webp' : type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : undefined;
  if (ext) return cataloguePhotoSpanMm(createHash('sha256').update(bytes).digest('hex') + '.' + ext);
}

function registrationFile(orgId: string, photo: string) {
  const owner = createHash('sha256').update(orgId).digest('hex');
  return path.join(env.UPLOAD_DIR, '.catalogue-photo-spans', owner, CataloguePhotoIdSchema.parse(photo) + '.json');
}

export async function cataloguePhotoRegistration(orgId: string, photo: string) {
  const filename = registrationFile(orgId, photo);
  try {
    const spanMm = CataloguePhotoSpanSchema.parse(JSON.parse(await fs.readFile(filename, 'utf8')));
    return { spanMm, source: 'measured' as const };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { spanMm: cataloguePhotoSpanMm(photo), source: 'supplier-layout' as const };
  }
}

export async function registerCataloguePhotoSpan(orgId: string, photo: string, spanMm: PhotoSpan) {
  const filename = registrationFile(orgId, photo);
  const temp = filename + '.' + randomUUID();
  await fs.mkdir(path.dirname(filename), { recursive: true });
  try {
    await fs.writeFile(temp, JSON.stringify(CataloguePhotoSpanSchema.parse(spanMm)), { flag: 'wx' });
    await fs.rename(temp, filename);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

export async function snapshotCataloguePhotoSpans(orgId: string, files: Record<string, string>) {
  const entries = await Promise.all([...new Set(Object.values(files))]
    .filter(file => CataloguePhotoIdSchema.safeParse(file).success)
    .map(async photo => [photo, (await cataloguePhotoRegistration(orgId, photo)).spanMm] as const));
  return CataloguePhotoSpanSnapshotSchema.parse(Object.fromEntries(entries.filter(([, span]) => span)));
}

export function legacyCataloguePhotoSpans(files?: Record<string, string>) {
  return CataloguePhotoSpanSnapshotSchema.parse(Object.fromEntries(Object.values(files ?? {}).flatMap(photo => {
    const span = cataloguePhotoSpanMm(photo);
    return span ? [[photo, span]] : [];
  })));
}
