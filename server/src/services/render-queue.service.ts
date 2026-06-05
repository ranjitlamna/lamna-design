/**
 * Render queue with three execution paths:
 *
 *   1. **BullMQ + Blender worker** - when both `REDIS_URL` and `BLENDER_PATH`
 *      are configured. Jobs are pushed onto the `renders` queue and consumed
 *      by `worker/render-worker.ts` (or any Worker process pointing at the
 *      same Redis), which calls Blender headless and writes the PNG into
 *      `UPLOAD_DIR/renders/`.
 *
 *   2. **Inline Blender** - when only `BLENDER_PATH` is set we render
 *      synchronously in-process. Useful for single-node deployments and
 *      end-to-end tests.
 *
 *   3. **In-memory placeholder** - dev fallback. After ~1.5s the job is
 *      marked done with a fake output URL so the UI can be wired up without
 *      Blender or Redis installed.
 */
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { blenderEnabled, renderWithBlender } from './blender-renderer.js';
import { convertWithBlender, blenderConvertEnabled } from './blender-convert.js';
import * as notifications from './notifications.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';

export interface EnqueueParams {
  jobId: string;
  kind: 'still_4k' | 'panorama_360';
  designId: string;
  /** Phase 12 — Blender engine selector. */
  engine?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
  lighting?: {
    timeOfDay?: 'dawn' | 'noon' | 'dusk' | 'night';
    hdri?: string;
    hdriStrength?: number;
    exposure?: number;
    sun?: { azimuthDeg: number; elevationDeg: number; strength: number; color?: string };
  };
  /** 360° pano horizontal resolution tier (passed to `blender-render.py`). */
  panoResolution?: '4k' | '6k' | '8k';
}

interface QueueAdapter {
  enqueue(params: EnqueueParams): Promise<void>;
}

async function markRunning(jobId: string) {
  await prisma.renderJob
    .update({ where: { id: jobId }, data: { status: 'running' } })
    .catch(() => undefined);
}

async function markDone(jobId: string, outputUrl: string) {
  const job = await prisma.renderJob
    .update({ where: { id: jobId }, data: { status: 'done', outputUrl } })
    .catch(() => null);
  if (job) await fanoutRenderNotification(job, 'render.done', outputUrl);
}

async function markFailed(jobId: string, err: unknown) {
  const prior = await prisma.renderJob.findUnique({
    where: { id: jobId },
    select: { orgId: true, creditCost: true, status: true, designId: true, kind: true },
  });
  if (!prior) return;
  const errMsg = String(err).slice(0, 1000);
  if (prior.status === 'failed') {
    await prisma.renderJob
      .update({ where: { id: jobId }, data: { error: errMsg } })
      .catch(() => undefined);
    return;
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.renderJob.update({
        where: { id: jobId },
        data: { status: 'failed', error: errMsg },
      });
      if (prior.creditCost > 0) {
        await tx.renderCredits.upsert({
          where: { orgId: prior.orgId },
          create: { orgId: prior.orgId, balance: prior.creditCost },
          update: { balance: { increment: prior.creditCost } },
        });
      }
    });
  } catch (e) {
    logger.warn({ e, jobId }, 'markFailed transaction failed');
  }
  await fanoutRenderNotification(
    { id: jobId, orgId: prior.orgId, designId: prior.designId, kind: prior.kind },
    'render.failed'
  );
}

/**
 * Fan-out a render job notification. Render jobs are org-scoped (no
 * authorId on the model today), so we broadcast to all org users — fewer
 * surprises than dropping the alert altogether.
 */
async function fanoutRenderNotification(
  job: { id: string; orgId: string; designId: string; kind: string },
  kind: 'render.done' | 'render.failed',
  outputUrl?: string
): Promise<void> {
  try {
    await notifications.notifyOrg({
      orgId: job.orgId,
      kind,
      title:
        kind === 'render.done'
          ? `Render ready (${job.kind})`
          : `Render failed (${job.kind})`,
      href: `/designs/${job.designId}`,
      meta: { jobId: job.id, designId: job.designId, kind: job.kind, outputUrl: outputUrl ?? null },
    });
  } catch (err) {
    logger.warn({ err, jobId: job.id }, 'render notification fan-out failed');
  }
  void scheduleWebhookDeliveries(job.orgId, kind, {
    jobId: job.id,
    designId: job.designId,
    kind: job.kind,
    outputUrl: outputUrl ?? null,
  });
}

class InMemoryQueue implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    setTimeout(async () => {
      try {
        await markDone(params.jobId, `/uploads/render-${params.jobId}.png`);
      } catch (err) {
        logger.error({ err, jobId: params.jobId }, 'in-memory render failed');
        await markFailed(params.jobId, err);
      }
    }, 1500);
  }
}

class InlineBlenderQueue implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    setImmediate(async () => {
      try {
        await markRunning(params.jobId);
        const { outputUrl } = await renderWithBlender(params);
        await markDone(params.jobId, outputUrl);
      } catch (err) {
        logger.error({ err, jobId: params.jobId }, 'inline blender render failed');
        await markFailed(params.jobId, err);
      }
    });
  }
}

class BullMQAdapter implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    try {
      // @ts-expect-error optional dependency
      const { Queue } = await import('bullmq');
      // @ts-expect-error optional dependency
      const IORedis = (await import('ioredis')).default;
      const connection = new IORedis(env.REDIS_URL);
      const queue = new Queue('renders', { connection });
      await queue.add(params.kind, params, { jobId: params.jobId });
    } catch (err) {
      logger.warn({ err }, 'BullMQ enqueue failed - falling back');
      const fallback: QueueAdapter = blenderEnabled()
        ? new InlineBlenderQueue()
        : new InMemoryQueue();
      await fallback.enqueue(params);
    }
  }
}

function pickAdapter(): QueueAdapter {
  if (env.REDIS_URL) return new BullMQAdapter();
  if (blenderEnabled()) return new InlineBlenderQueue();
  return new InMemoryQueue();
}

const queue: QueueAdapter = pickAdapter();

export async function enqueueRender(params: EnqueueParams) {
  await queue.enqueue(params);
}

/**
 * Enqueue an asset-conversion job (`.skp`/`.blend` import or `.blend`
 * export). Mirrors the render queue's three-tier adapter strategy:
 * BullMQ when Redis is up, otherwise inline blender, otherwise an
 * in-memory dev placeholder that just marks the job done.
 */
export interface EnqueueConvertParams {
  jobId: string;
  designId?: string;
  kind: 'import_skp' | 'import_blend' | 'import_ifc' | 'export_blend';
  inputPath: string;
  outputBasename: string;
}

export async function enqueueConvert(params: EnqueueConvertParams) {
  if (env.REDIS_URL) {
    try {
      // @ts-expect-error optional dependency
      const { Queue } = await import('bullmq');
      // @ts-expect-error optional dependency
      const IORedis = (await import('ioredis')).default;
      const connection = new IORedis(env.REDIS_URL);
      const queue = new Queue('renders', { connection });
      await queue.add(params.kind, params, { jobId: params.jobId });
      return;
    } catch (err) {
      logger.warn({ err }, 'BullMQ convert enqueue failed - falling back');
    }
  }
  if (blenderConvertEnabled()) {
    setImmediate(async () => {
      try {
        await markRunning(params.jobId);
        const { outputUrl } = await convertWithBlender({
          mode: params.kind,
          inputPath: params.inputPath,
          outputBasename: params.outputBasename,
        });
        await markDone(params.jobId, outputUrl);
      } catch (err) {
        logger.error({ err, jobId: params.jobId }, 'inline blender convert failed');
        await markFailed(params.jobId, err);
      }
    });
    return;
  }
  // Dev placeholder: pretend the conversion succeeded so the UI flow is
  // exercisable without Blender on the host.
  setTimeout(() => {
    void markDone(params.jobId, `/uploads/${params.kind === 'export_blend' ? 'exports' : 'imports'}/${params.outputBasename}`);
  }, 1500);
}
