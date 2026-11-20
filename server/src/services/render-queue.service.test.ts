import { describe, expect, it } from 'vitest';
import { getRenderQueueMode } from './render-worker-health.service.js';

describe('getRenderQueueMode', () => {
  it('returns cpu-preview when neither Redis nor Blender is set', () => {
    expect(getRenderQueueMode({ redisUrl: null, blender: false })).toBe('cpu-preview');
  });

  it('returns bullmq when Redis is set, even if this machine has a different .env', () => {
    expect(getRenderQueueMode({ redisUrl: 'redis://127.0.0.1:6379', blender: false })).toBe('bullmq');
  });
});

describe('verifyRenderOutputOnDisk', () => {
  it('returns false for missing upload artifact', async () => {
    const { verifyRenderOutputOnDisk } = await import('./render-queue.service.js');
    expect(await verifyRenderOutputOnDisk('/uploads/renders/does-not-exist-unit-test.png')).toBe(
      false
    );
  });

  it('returns true for non-upload URLs (external)', async () => {
    const { verifyRenderOutputOnDisk } = await import('./render-queue.service.js');
    expect(await verifyRenderOutputOnDisk('https://example.com/render.png')).toBe(true);
  });
});
