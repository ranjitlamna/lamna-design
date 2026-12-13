import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { renderSwatchPath, renderTextureId, storeRenderTexture } from './render-catalogue-swatches.js';

it('reuses an identical swatch and atomically repairs corrupt bytes', async () => {
  const previous = env.UPLOAD_DIR;
  env.UPLOAD_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'lamna-pinned-swatch-'));
  const rename = vi.spyOn(fs, 'rename');
  try {
    const bytes = Buffer.from('pinned texture');
    const file = await storeRenderTexture(bytes, 'png');
    const dest = renderSwatchPath(file);
    rename.mockClear();
    expect(await storeRenderTexture(bytes, 'png')).toBe(file);
    expect(rename).not.toHaveBeenCalled();
    await fs.writeFile(dest, 'corrupt');
    expect(await storeRenderTexture(bytes, 'png')).toBe(file);
    expect(rename).toHaveBeenCalledOnce();
    expect(await fs.readFile(dest)).toEqual(bytes);
    expect(await fs.readdir(path.dirname(dest))).toEqual([file]);
  } finally {
    rename.mockRestore();
    const uploadDir = env.UPLOAD_DIR;
    env.UPLOAD_DIR = previous;
    await fs.rm(uploadDir, { recursive: true, force: true });
  }
});

it('accepts a concurrent publication only when it contains the same bytes', async () => {
  const previous = env.UPLOAD_DIR;
  env.UPLOAD_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'lamna-swatch-race-'));
  const rename = vi.spyOn(fs, 'rename');
  try {
    const bytes = Buffer.from('pinned texture');
    const file = renderTextureId(bytes, 'png');
    const dest = renderSwatchPath(file);
    const error = Object.assign(new Error('Destination in use'), { code: 'EPERM' });
    rename.mockImplementationOnce(async () => {
      await fs.writeFile(dest, bytes);
      throw error;
    });
    expect(await storeRenderTexture(bytes, 'png')).toBe(file);
    expect(await fs.readdir(path.dirname(dest))).toEqual([file]);

    const otherBytes = Buffer.from('another texture');
    const otherFile = renderTextureId(otherBytes, 'png');
    rename.mockImplementationOnce(async () => {
      await fs.writeFile(renderSwatchPath(otherFile), 'corrupt');
      throw error;
    });
    await expect(storeRenderTexture(otherBytes, 'png')).rejects.toBe(error);
    expect((await fs.readdir(path.dirname(dest))).sort()).toEqual([file, otherFile].sort());
  } finally {
    rename.mockRestore();
    const uploadDir = env.UPLOAD_DIR;
    env.UPLOAD_DIR = previous;
    await fs.rm(uploadDir, { recursive: true, force: true });
  }
});
