import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/env.js', () => ({
  env: {
    RENDER_AI_ENHANCE: false,
    RENDER_ENHANCE_PROVIDER: '',
    LAMNAPLUS_WEBHOOK_SECRET: '',
    LAMNAPLUS_API_URL: 'http://localhost:9999',
    UPLOAD_DIR: './uploads',
    LOG_LEVEL: 'silent',
  },
}));

import { aiEnhanceReady, enhanceRenderedImage, uploadsPathFromUrl } from './render-enhance.service.js';

function tinyPng(width = 8, height = 8): Buffer {
  const img = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    img.data[i * 4] = 120;
    img.data[i * 4 + 1] = 100;
    img.data[i * 4 + 2] = 80;
    img.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(img);
}

describe('enhanceRenderedImage', () => {
  let tmpDir: string;
  let inputPath: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-enhance-'));
    inputPath = path.join(tmpDir, 'out.png');
    await fs.writeFile(inputPath, tinyPng());
    const { env } = await import('../config/env.js');
    (env as { RENDER_AI_ENHANCE: boolean }).RENDER_AI_ENHANCE = false;
    (env as { LAMNAPLUS_WEBHOOK_SECRET: string }).LAMNAPLUS_WEBHOOK_SECRET = '';
    (env as { RENDER_ENHANCE_PROVIDER: string }).RENDER_ENHANCE_PROVIDER = '';
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  it('byte-identical passthrough when RENDER_AI_ENHANCE is off', async () => {
    expect(aiEnhanceReady()).toBe(false);
    const r = await enhanceRenderedImage({ inputPath, jobId: 'j1', orgId: 'o1' });
    expect(r.enhanced).toBe(false);
    expect(r.note).toBe('provider_not_configured');
    expect(r.outputPath).toBe(inputPath);
  });

  it('does not local-tone when the flag is on but the provider is not real', async () => {
    const { env } = await import('../config/env.js');
    (env as { RENDER_AI_ENHANCE: boolean }).RENDER_AI_ENHANCE = true;
    (env as { LAMNAPLUS_WEBHOOK_SECRET: string }).LAMNAPLUS_WEBHOOK_SECRET = 'secret';
    (env as { RENDER_ENHANCE_PROVIDER: string }).RENDER_ENHANCE_PROVIDER = 'sharp';
    expect(aiEnhanceReady()).toBe(false);
    const r = await enhanceRenderedImage({ inputPath, jobId: 'j2', orgId: 'o1' });
    expect(r.enhanced).toBe(false);
    expect(r.note).toBe('provider_not_configured');
    expect(r.outputPath).toBe(inputPath);
  });

  it('skips Plus call for oversized images', async () => {
    const { env } = await import('../config/env.js');
    (env as { RENDER_AI_ENHANCE: boolean }).RENDER_AI_ENHANCE = true;
    (env as { LAMNAPLUS_WEBHOOK_SECRET: string }).LAMNAPLUS_WEBHOOK_SECRET = 'secret';
    (env as { RENDER_ENHANCE_PROVIDER: string }).RENDER_ENHANCE_PROVIDER = 'openai-edit';
    const bigPath = path.join(tmpDir, 'big.png');
    await fs.writeFile(bigPath, Buffer.alloc(61 * 1024 * 1024));
    const r = await enhanceRenderedImage({ inputPath: bigPath, jobId: 'j3', orgId: 'o1' });
    expect(r.enhanced).toBe(false);
    expect(r.note).toBe('too_large');
  });

  it('writes enhanced file when upstream returns imageBase64', async () => {
    const { env } = await import('../config/env.js');
    (env as { RENDER_AI_ENHANCE: boolean }).RENDER_AI_ENHANCE = true;
    (env as { LAMNAPLUS_WEBHOOK_SECRET: string }).LAMNAPLUS_WEBHOOK_SECRET = 'secret';
    (env as { RENDER_ENHANCE_PROVIDER: string }).RENDER_ENHANCE_PROVIDER = 'openai-edit';
    const payload = Buffer.from('enhanced-png').toString('base64');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        expect(body.provider).toBe('openai-edit');
        expect(body.prompt).toContain('Preserve exact geometry');
        return {
          ok: true,
          json: async () => ({ enhanced: true, imageBase64: payload, note: 'sharp_tone_enhance_v1' }),
        };
      })
    );
    const r = await enhanceRenderedImage({
      inputPath,
      jobId: 'j4',
      orgId: 'o1',
      designId: 'd1',
      useProjectMaterials: false,
    });
    expect(r.enhanced).toBe(true);
    expect(r.outputPath).toMatch(/-enhanced\.png$/i);
    const bytes = await fs.readFile(r.outputPath);
    expect(bytes.toString()).toBe('enhanced-png');
  });

  it('keeps the original when the provider fails', async () => {
    const { env } = await import('../config/env.js');
    (env as { RENDER_AI_ENHANCE: boolean }).RENDER_AI_ENHANCE = true;
    (env as { LAMNAPLUS_WEBHOOK_SECRET: string }).LAMNAPLUS_WEBHOOK_SECRET = 'secret';
    (env as { RENDER_ENHANCE_PROVIDER: string }).RENDER_ENHANCE_PROVIDER = 'openai-edit';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 }))
    );
    const r = await enhanceRenderedImage({ inputPath, jobId: 'j5', orgId: 'o1' });
    expect(r.enhanced).toBe(false);
    expect(r.note).toBe('provider_failed');
    expect(r.outputPath).toBe(inputPath);
  });
});

describe('uploadsPathFromUrl', () => {
  it('maps /uploads/ paths to UPLOAD_DIR', () => {
    const p = uploadsPathFromUrl('/uploads/renders/foo.png');
    expect(p).toContain('renders');
    expect(p).toMatch(/foo\.png$/);
  });

  it('returns null for non-upload URLs', () => {
    expect(uploadsPathFromUrl('https://cdn.example/x.png')).toBeNull();
  });
});
