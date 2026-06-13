import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { enhancePngRegion, maskToWeights } from './localImageOps.js';

function solidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const img = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    img.data[i * 4] = rgb[0];
    img.data[i * 4 + 1] = rgb[1];
    img.data[i * 4 + 2] = rgb[2];
    img.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(img);
}

/** Left half white (apply), right half black (keep). */
function halfMask(width: number, height: number): Buffer {
  const img = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = x < width / 2 ? 255 : 0;
      const i = (y * width + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(img);
}

describe('enhancePngRegion', () => {
  it('changes pixels across the whole frame without a mask', () => {
    const src = solidPng(16, 16, [120, 100, 80]);
    const out = PNG.sync.read(enhancePngRegion(src, undefined, { contrast: 0.5, saturation: 0.3 }));
    const ref = PNG.sync.read(src);
    expect(Buffer.compare(out.data, ref.data)).not.toBe(0);
  });

  it('only modifies the masked region (feather-adjusted)', () => {
    const src = solidPng(32, 32, [120, 100, 80]);
    const mask = halfMask(32, 32);
    const out = PNG.sync.read(enhancePngRegion(src, mask, { contrast: 0.6, saturation: 0.4 }));
    const ref = PNG.sync.read(src);

    // Far-left pixel inside mask: changed.
    const li = (16 * 32 + 2) * 4;
    expect(out.data[li]).not.toBe(ref.data[li]);
    // Far-right pixel well outside the feather band: unchanged.
    const ri = (16 * 32 + 30) * 4;
    expect(out.data[ri]).toBe(ref.data[ri]);
  });
});

describe('maskToWeights', () => {
  it('scales a small mask to the target resolution', () => {
    const mask = halfMask(8, 8);
    const w = maskToWeights(mask, 64, 64, 0);
    expect(w).toHaveLength(64 * 64);
    expect(w[32 * 64 + 4]!).toBeGreaterThan(0.9); // left = white
    expect(w[32 * 64 + 60]!).toBeLessThan(0.1); // right = black
  });
});
