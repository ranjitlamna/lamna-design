import { describe, expect, it } from 'vitest';
import { getRenderQueueMode, workerCyclesDevice } from './render-worker-health.service.js';

describe('getRenderQueueMode', () => {
  it('returns cpu-preview when neither Redis nor Blender is set', () => {
    expect(getRenderQueueMode({ redisUrl: null, blender: false })).toBe('cpu-preview');
  });

  it('returns bullmq when Redis is set, even if this machine has a different .env', () => {
    expect(getRenderQueueMode({ redisUrl: 'redis://127.0.0.1:6379', blender: false })).toBe('bullmq');
  });
});

describe('workerCyclesDevice', () => {
  const cpu = { rawname: 'bull:queue:w:lamna-cycles-cpu' };
  const gpu = { rawname: 'bull:queue:w:lamna-cycles-gpu' };
  it('reports the actual mix of live Cycles workers', () => {
    expect(workerCyclesDevice([cpu, cpu])).toBe('cpu');
    expect(workerCyclesDevice([gpu])).toBe('gpu');
    expect(workerCyclesDevice([cpu, gpu])).toBe('mixed');
  });
  it('keeps device status unknown when a worker has not reported a device', () => {
    expect(workerCyclesDevice([])).toBe('unknown');
    expect(workerCyclesDevice([gpu, { rawname: 'bull:queue' }])).toBe('unknown');
    expect(workerCyclesDevice([{ rawname: 'bull:queue:w:lamna-cycles-unknown' }])).toBe('unknown');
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
