import { env } from '../config/env.js';
import { blenderEnabled } from './blender-renderer.js';
import { detectBlenderPath } from '../lib/blender-path.js';

export type RenderQueueMode = 'bullmq' | 'inline-blender' | 'cpu-preview';

export interface RenderWorkerHealth {
  mode: RenderQueueMode;
  blenderConfigured: boolean;
  /** Resolved path when Blender is configured (from env or auto-detect). */
  blenderPath: string | null;
  redisConfigured: boolean;
  /** True when a BullMQ worker is registered for the `renders` queue. */
  workerListening: boolean;
  /** EEVEE/Cycles photoreal path is available (inline or queued worker). */
  photorealReady: boolean;
  /** Human-readable status for UI banner. */
  message: string;
  /** Actionable setup steps (empty when photorealReady). */
  setupSteps: string[];
  docsPath: string;
}

export function getRenderQueueMode(): RenderQueueMode {
  if (env.REDIS_URL) return 'bullmq';
  if (blenderEnabled()) return 'inline-blender';
  return 'cpu-preview';
}

export async function countBullMqWorkers(): Promise<number> {
  if (!env.REDIS_URL) return 0;
  try {
    // @ts-expect-error optional dependency
    const { Queue } = await import('bullmq');
    // @ts-expect-error optional dependency
    const IORedis = (await import('ioredis')).default;
    const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
    try {
      const queue = new Queue('renders', { connection });
      const workers = await queue.getWorkers();
      return workers.length;
    } finally {
      await connection.quit().catch(() => undefined);
    }
  } catch {
    return 0;
  }
}

export async function getRenderWorkerHealth(): Promise<RenderWorkerHealth> {
  const mode = getRenderQueueMode();
  const blenderPath = blenderEnabled() ? env.BLENDER_PATH! : detectBlenderPath();
  const blenderConfigured = Boolean(blenderPath);
  const redisConfigured = Boolean(env.REDIS_URL);
  const workerCount = mode === 'bullmq' ? await countBullMqWorkers() : 0;
  const workerListening = workerCount > 0;

  let photorealReady = false;
  let message = '';
  const setupSteps: string[] = [];

  if (mode === 'inline-blender') {
    photorealReady = true;
    message = 'Photoreal renders run inline in the API process (REDIS_URL unset).';
  } else if (mode === 'bullmq' && blenderConfigured && workerListening) {
    photorealReady = true;
    message = `Render worker online (${workerCount} worker${workerCount === 1 ? '' : 's'}).`;
  } else if (mode === 'bullmq' && blenderConfigured && !workerListening) {
    // render-queue.service falls back to inline Blender when no BullMQ workers are registered.
    photorealReady = true;
    message =
      'Render worker offline — photoreal jobs run inline in the API until you start npm run render:worker.';
    setupSteps.push('Optional: npm run render:worker for background queue (keeps API responsive).');
  } else if (mode === 'bullmq' && !blenderConfigured) {
    message = 'Render worker queue active but BLENDER_PATH is not set — CPU preview runs instead.';
    setupSteps.push('Install Blender 3.6+ and set BLENDER_PATH in server/.env');
    setupSteps.push('Run: npm run render:worker');
  } else {
    message = 'CPU preview mode — renders are flat-shaded previews, not photoreal EEVEE/Cycles.';
    setupSteps.push('Install Blender and set BLENDER_PATH in server/.env');
    setupSteps.push('Optional: REDIS_URL=redis://127.0.0.1:6379 + npm run render:worker');
  }

  return {
    mode,
    blenderConfigured,
    blenderPath: blenderPath ?? null,
    redisConfigured,
    workerListening,
    photorealReady,
    message,
    setupSteps,
    docsPath: 'docs/render-worker.md',
  };
}
