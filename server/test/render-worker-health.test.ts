import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/config/env.js', () => ({
  env: { REDIS_URL: 'redis://127.0.0.1:6379', BLENDER_PATH: '/usr/bin/blender' },
}));

vi.mock('../src/services/blender-renderer.js', () => ({
  blenderEnabled: () => true,
}));

vi.mock('../src/lib/blender-path.js', () => ({
  detectBlenderPath: () => '/usr/bin/blender',
}));

describe('getRenderWorkerHealth', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks photorealReady when BullMQ worker offline but Blender configured (inline fallback)', async () => {
    vi.doMock('bullmq', () => ({
      Queue: class {
        async getWorkers() {
          return [];
        }
      },
    }));
    vi.doMock('ioredis', () => ({
      default: class {
        async quit() {}
      },
    }));

    const { getRenderWorkerHealth } = await import('../src/services/render-worker-health.service.js');
    const health = await getRenderWorkerHealth();
    expect(health.mode).toBe('bullmq');
    expect(health.blenderConfigured).toBe(true);
    expect(health.workerListening).toBe(false);
    expect(health.photorealReady).toBe(true);
    expect(health.message).toMatch(/inline/i);
  });
});
