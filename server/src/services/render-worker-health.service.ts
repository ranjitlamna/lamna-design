import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { blenderEnabled, probeCyclesDevice, type CyclesDevice } from './blender-renderer.js';
import { detectBlenderPath } from '../lib/blender-path.js';
import { openRedis } from '../lib/redisConnection.js';

export type RenderQueueMode = 'bullmq' | 'inline-blender' | 'cpu-preview';
export const CYCLES_WORKER_NAME = 'lamna-cycles-';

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
  /** Device discovery for the processing fleet, not the browser or API host. */
  cyclesDevice: CyclesDevice | 'mixed';
  /** Human-readable status for UI banner. */
  message: string;
  /** Actionable setup steps (empty when photorealReady). */
  setupSteps: string[];
  docsPath: string;
}

export function getRenderQueueMode(flags?: {
  redisUrl?: string | null;
  blender?: boolean;
}): RenderQueueMode {
  const redisUrl = flags && 'redisUrl' in flags ? flags.redisUrl : env.REDIS_URL;
  const blender = flags && 'blender' in flags ? flags.blender : blenderEnabled();
  if (redisUrl) return 'bullmq';
  if (blender) return 'inline-blender';
  return 'cpu-preview';
}

async function listBullMqWorkers(): Promise<Array<{ rawname?: string }>> {
  if (!env.REDIS_URL) return [];
  let connection: { quit: () => Promise<unknown> } | undefined;
  try {
    // Fail fast. The worker process uses its own long-lived connection.
    // A dead Redis must not hang health checks or still enqueue.
    connection = openRedis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: 1000,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    const queue = new Queue('renders', { connection: connection as never });
    return await Promise.race([
      queue.getWorkers(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('redis timeout')), 2000);
      }),
    ]);
  } catch {
    return [];
  } finally {
    await connection?.quit().catch(() => undefined);
  }
}

export async function countBullMqWorkers(): Promise<number> {
  return (await listBullMqWorkers()).length;
}

export function workerCyclesDevice(workers: Array<{ rawname?: string }>): RenderWorkerHealth['cyclesDevice'] {
  const names = workers.map(worker => worker.rawname ?? '');
  const identified = (device: CyclesDevice) => names.filter(name => name.endsWith(`:w:${CYCLES_WORKER_NAME}${device}`)).length;
  const cpu = identified('cpu'), gpu = identified('gpu');
  if (cpu + gpu !== names.length || names.length === 0) return 'unknown';
  if (cpu && gpu) return 'mixed';
  return gpu ? 'gpu' : 'cpu';
}

export async function getRenderWorkerHealth(): Promise<RenderWorkerHealth> {
  const mode = getRenderQueueMode();
  const blenderPath = blenderEnabled() ? env.BLENDER_PATH! : detectBlenderPath();
  const blenderConfigured = Boolean(blenderPath);
  const redisConfigured = Boolean(env.REDIS_URL);
  const workers = mode === 'bullmq' ? await listBullMqWorkers() : [];
  const workerCount = workers.length;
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
    cyclesDevice: workerListening ? workerCyclesDevice(workers) : photorealReady ? await probeCyclesDevice() : 'unknown',
    message,
    setupSteps,
    docsPath: 'docs/render-worker.md',
  };
}
