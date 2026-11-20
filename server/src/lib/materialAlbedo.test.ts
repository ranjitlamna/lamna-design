import { describe, expect, it } from 'vitest';
import { sniffImageExt, fsPathFromUploadUrl } from './materialAlbedo.js';

describe('sniffImageExt', () => {
  it('detects jpeg magic', () => {
    expect(sniffImageExt(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe('jpg');
  });

  it('detects png magic', () => {
    expect(sniffImageExt(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'png'
    );
  });

  it('rejects unknown bytes', () => {
    expect(sniffImageExt(Buffer.from([0x00, 0x01, 0x02]))).toBeNull();
  });
});

describe('fsPathFromUploadUrl', () => {
  it('maps public uploads URL onto UPLOAD_DIR', () => {
    const p = fsPathFromUploadUrl('/uploads/materials/org1/m1-albedo.jpg');
    expect(p).toBeTruthy();
    expect(p!.replace(/\\/g, '/')).toMatch(/materials\/org1\/m1-albedo\.jpg$/);
  });

  it('rejects non-uploads paths', () => {
    expect(fsPathFromUploadUrl('/api/v1/materials')).toBeNull();
  });
});
