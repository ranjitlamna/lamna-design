import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cataloguePhotoSpanMm, servedPhotoSpanMm } from './catalogue-photo-span.js';

const swatch = (file: string) => readFileSync(new URL('../../../web/public/laminates/fine-touch/' + file, import.meta.url));

it('keeps the registered scale when rendering the original Celtic Oak JPEG', () => {
  const original = servedPhotoSpanMm(swatch('SF-701.jpg'), 'image/jpeg');
  expect(original).toEqual([1225, 2443]);
  expect(cataloguePhotoSpanMm('3048a946ff690d5d0529e51734098e0d987ad3f8c3bb396e284a563f4353cc2d.webp')).toEqual(original);
});

it.each(['SF-702.jpg','HW-712.jpg','SF-716.jpg'])('does not transfer registration to %s', file => {
  expect(servedPhotoSpanMm(swatch(file), 'image/jpeg')).toBeUndefined();
});
