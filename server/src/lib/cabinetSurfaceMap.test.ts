import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { validCabinetSurfaceMap } from './cabinetSurfaceMap.js';

it('accepts a decoded PNG and rejects fake signatures, oversized headers, and truncation', () => {
  const image = PNG.sync.write(new PNG({ width: 2, height: 2 }));
  expect(validCabinetSurfaceMap(image, 'roughness')).toBe(true);
  expect(validCabinetSurfaceMap(image, 'normal')).toBe(true);
  expect(validCabinetSurfaceMap(image.subarray(0, 33), 'normal')).toBe(false);
  expect(validCabinetSurfaceMap(Buffer.from('not an image'), 'roughness')).toBe(false);
  const oversized = Buffer.from(image);
  oversized.writeUInt32BE(4097, 16);
  expect(validCabinetSurfaceMap(oversized, 'normal')).toBe(false);
  const grayscale = PNG.sync.write(new PNG({ width: 2, height: 2 }), { colorType: 0 });
  expect(validCabinetSurfaceMap(grayscale, 'roughness')).toBe(true);
  expect(validCabinetSurfaceMap(grayscale, 'normal')).toBe(false);
});
