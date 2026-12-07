import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { env } from '../config/env.js';
import { renderTextureId } from './render-catalogue-swatches.js';
import { cataloguePhotoRegistration, cataloguePhotoSpanMm, legacyCataloguePhotoSpans,
  registerCataloguePhotoSpan, servedPhotoSpanMm, snapshotCataloguePhotoSpans } from './catalogue-photo-span.js';

const swatch = (file: string) => readFileSync(new URL('../../../web/public/laminates/fine-touch/' + file, import.meta.url));

it('keeps the registered scale when rendering the original Celtic Oak JPEG', () => {
  const original = servedPhotoSpanMm(swatch('SF-701.jpg'), 'image/jpeg');
  expect(original).toEqual([1225, 2443]);
  expect(cataloguePhotoSpanMm('3048a946ff690d5d0529e51734098e0d987ad3f8c3bb396e284a563f4353cc2d.webp')).toEqual(original);
});

it.each(['SF-702.jpg','HW-712.jpg','SF-716.jpg'])('does not transfer registration to %s', file => {
  expect(servedPhotoSpanMm(swatch(file), 'image/jpeg')).toBeUndefined();
});

it('keeps organisation and rendition measurements separate from frozen and legacy renders', async () => {
  const original = env.UPLOAD_DIR;
  const directory = await mkdtemp(join(tmpdir(), 'catalogue-photo-'));
  env.UPLOAD_DIR = directory;
  try {
    const originalPhoto = renderTextureId(swatch('SF-701.jpg'), 'jpg');
    const replacementPhoto = renderTextureId(swatch('SF-702.jpg'), 'jpg');
    const files = { '701': originalPhoto, '702': replacementPhoto };
    expect(await snapshotCataloguePhotoSpans('org-a', files)).toEqual({ [originalPhoto]: [1225, 2443] });
    await registerCataloguePhotoSpan('org-a', originalPhoto, [1230, 2450]);
    const frozen = await snapshotCataloguePhotoSpans('org-a', files);
    await registerCataloguePhotoSpan('org-a', originalPhoto, [1235, 2460]);
    expect(frozen).toEqual({ [originalPhoto]: [1230, 2450] });
    expect(await snapshotCataloguePhotoSpans('org-a', files)).toEqual({ [originalPhoto]: [1235, 2460] });
    expect(await cataloguePhotoRegistration('org-b', originalPhoto)).toEqual({ spanMm: [1225, 2443], source: 'supplier-layout' });
    expect(await cataloguePhotoRegistration('org-a', replacementPhoto)).toMatchObject({ spanMm: undefined });
    expect(legacyCataloguePhotoSpans(files)).toEqual({ [originalPhoto]: [1225, 2443] });
  } finally {
    env.UPLOAD_DIR = original;
    await rm(directory, { recursive: true, force: true });
  }
});
