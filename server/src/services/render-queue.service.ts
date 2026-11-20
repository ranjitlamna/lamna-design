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
 *   3. **CPU preview** - no-Blender fallback. Software-rasterizes the actual
 *      design scene to a real PNG under `UPLOAD_DIR/renders/` so the job has
 *      a verifiable artifact (clearly labelled a preview in the payload).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { blenderEnabled, renderWithBlender } from './blender-renderer.js';
import { blenderConvertEnabled, convertWithBlender } from './blender-convert.js';
import type { BlenderStillKind } from './render-kinds.js';
import { renderPreviewForJob } from './preview-renderer.js';
import { refundablePurchasedDebit } from './render-pricing.service.js';
import { TooManyRequests } from '../errors.js';
import { renderQueueWouldExceed, renderSlaFromJobs } from '../lib/renderQueueGuard.js';
import { applyPostRenderEnhance } from './render-enhance.service.js';
import * as notifications from './notifications.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';
import { countBullMqWorkers } from './render-worker-health.service.js';

export interface EnqueueParams {
  jobId: string;
  kind: BlenderStillKind;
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
  camera?: { pos: [number, number, number]; target: [number, number, number]; fovDeg: number };
  /** DesignVersion id frozen at enqueue (R-02). */
  designVersionId?: string;
}

interface QueueAdapter {
  enqueue(params: EnqueueParams): Promise<void>;
}

async function markRunning(jobId: string) {
  await prisma.renderJob
    .update({ where: { id: jobId }, data: { status: 'running' } })
    .catch(() => undefined);
}

/** Returns false when an `/uploads/…` artifact is missing or empty on disk. */
export async function verifyRenderOutputOnDisk(outputUrl: string): Promise<boolean> {
  if (!outputUrl.startsWith('/uploads/')) return true;
  const fsPath = path.join(path.resolve(env.UPLOAD_DIR), outputUrl.slice('/uploads/'.length));
  const stat = await fs.stat(fsPath).catch(() => null);
  return Boolean(stat && stat.size > 0);
}

async function markDone(jobId: string, outputUrl: string, payloadPatch?: Record<string, unknown>) {
  // Honesty guard: never flip a job to "done" unless the artifact actually
  // exists on disk. A "done" render whose image 404s is worse than a failed
  // one — the designer finds out at presentation time.
  if (!(await verifyRenderOutputOnDisk(outputUrl))) {
    logger.error({ jobId, outputUrl }, 'render output missing on disk — failing job');
    await markFailed(jobId, new Error(`Render output missing on disk: ${outputUrl}`));
    return;
  }
  const prior = await prisma.renderJob.findUnique({
    where: { id: jobId },
    select: { payload: true },
  });
  const mergedPayload =
    payloadPatch && prior?.payload && typeof prior.payload === 'object'
      ? { ...(prior.payload as object), ...payloadPatch }
      : payloadPatch ?? undefined;
  const job = await prisma.renderJob
    .update({
      where: { id: jobId },
      data: {
        status: 'done',
        outputUrl,
        ...(mergedPayload ? { payload: mergedPayload as object } : {}),
      },
    })
    .catch(() => null);
  if (job) await fanoutRenderNotification(job, 'render.done', outputUrl);
}

async function markFailed(jobId: string, err: unknown) {
  try {
    const prior = await prisma.renderJob.findUnique({
      where: { id: jobId },
      select: { orgId: true, status: true, designId: true, kind: true, payload: true },
    });
    if (!prior) return;
    const errMsg = String(err).slice(0, 1000);
    if (prior.status === 'failed') {
      await prisma.renderJob.update({ where: { id: jobId }, data: { error: errMsg } }).catch(() => undefined);
      return;
    }
    const refund = refundablePurchasedDebit(prior.payload);
    try {
      await prisma.$transaction(async (tx) => {
        await tx.renderJob.update({
          where: { id: jobId },
          data: { status: 'failed', error: errMsg },
        });
        if (refund > 0) {
          await tx.renderCredits.upsert({
            where: { orgId: prior.orgId },
            create: { orgId: prior.orgId, balance: refund },
            update: { balance: { increment: refund } },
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
  } catch (e) {
    logger.warn({ e, jobId }, 'markFailed skipped');
  }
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

/**
 * No-Blender fallback. Renders a real CPU preview PNG of the scene (flat
 * shaded 3/4 view) so the job has a verifiable artifact, and records in the
 * payload that this was a preview — not a photoreal Blender render.
 */
class CpuPreviewQueue implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    setImmediate(async () => {
      try {
        await markRunning(params.jobId);
        const { outputUrl } = await renderPreviewForJob({
          jobId: params.jobId,
          designId: params.designId,
          designVersionId: params.designVersionId,
          camera: params.camera,
        });
        const existing = await prisma.renderJob.findUnique({
          where: { id: params.jobId },
          select: { payload: true },
        });
        const prev =
          existing?.payload && typeof existing.payload === 'object' && !Array.isArray(existing.payload)
            ? (existing.payload as Record<string, unknown>)
            : {};
        await prisma.renderJob
          .update({
            where: { id: params.jobId },
            data: {
              payload: {
                ...prev,
                previewFallback: true,
                note: 'CPU preview render — configure BLENDER_PATH for photoreal output.',
              },
            },
          })
          .catch(() => undefined);
        await markDone(params.jobId, outputUrl);
      } catch (err) {
        logger.error({ err, jobId: params.jobId }, 'CPU preview render failed');
        await markFailed(params.jobId, err);
      }
    });
  }
}

class InlineBlenderQueue implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    setImmediate(async () => {
      try {
        await markRunning(params.jobId);
        let { outputUrl } = await renderWithBlender(params);
        const row = await prisma.renderJob.findUnique({
          where: { id: params.jobId },
          select: { orgId: true, payload: true, designId: true },
        });
        if (row?.orgId) {
          const applied = await applyPostRenderEnhance({
            jobId: params.jobId,
            designId: params.designId,
            outputUrl,
            payload: row.payload,
            orgId: row.orgId,
          });
          outputUrl = applied.outputUrl;
          await markDone(params.jobId, outputUrl, applied.enhanceMeta);
          return;
        }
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
        : new CpuPreviewQueue();
      await fallback.enqueue(params);
    }
  }
}

function pickAdapter(): QueueAdapter {
  if (env.REDIS_URL) return new BullMQAdapter();
  if (blenderEnabled()) return new InlineBlenderQueue();
  return new CpuPreviewQueue();
}

/** When Redis is up but no worker listens, fall back so jobs still complete. */
async function resolveQueueAdapter(): Promise<QueueAdapter> {
  if (env.REDIS_URL) {
    const workers = await countBullMqWorkers();
    if (workers > 0) return new BullMQAdapter();
    logger.warn('No BullMQ render workers — using inline/CPU fallback for this job');
    if (blenderEnabled()) return new InlineBlenderQueue();
    return new CpuPreviewQueue();
  }
  if (blenderEnabled()) return new InlineBlenderQueue();
  return new CpuPreviewQueue();
}

const queue: QueueAdapter = pickAdapter();

/** Fail queued/running jobs whose heartbeat is older than the Blender timeout, and refund them. */
export async function reapStaleRenderJobs(orgId: string): Promise<number> {
  const cutoff = new Date(Date.now() - env.BLENDER_TIMEOUT_MS);
  const stale = await prisma.renderJob.findMany({
    where: {
      orgId,
      status: { in: ['queued', 'running'] },
      updatedAt: { lt: cutoff },
    },
    select: { id: true },
    take: 50,
  });
  for (const job of stale) {
    await markFailed(job.id, new Error('watchdog: render worker timed out'));
  }
  return stale.length;
}

export async function assertOrgRenderCapacity(orgId: string) {
  const max = env.RENDER_MAX_INFLIGHT;
  if (!max) return;
  const inflight = await prisma.renderJob.count({
    where: { orgId, status: { in: ['queued', 'running'] } },
  });
  if (renderQueueWouldExceed({ inflight, maxInflight: max })) {
    throw TooManyRequests(`Render queue full (${inflight}/${max} inflight)`);
  }
}

export async function orgRenderSla(orgId: string) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const jobs = await prisma.renderJob.findMany({
    where: { orgId, createdAt: { gte: since } },
    select: { createdAt: true, updatedAt: true, status: true },
    take: 500,
  });
  const inflight = await prisma.renderJob.count({
    where: { orgId, status: { in: ['queued', 'running'] } },
  });
  return { ...renderSlaFromJobs(jobs), inflight, maxInflight: env.RENDER_MAX_INFLIGHT };
}

export async function enqueueRender(params: EnqueueParams) {
  const adapter = env.REDIS_URL ? await resolveQueueAdapter() : queue;
  await adapter.enqueue(params);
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
  kind: 'import_skp' | 'import_blend' | 'import_ifc' | 'import_obj' | 'import_fbx' | 'export_blend';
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
  // No Blender on this host — converting .skp/.blend/.ifc genuinely requires
  // it, so fail honestly instead of pretending the conversion succeeded.
  await markFailed(
    params.jobId,
    new Error(
      'Asset conversion requires Blender. Configure BLENDER_PATH (and optionally REDIS_URL for queued workers).'
    )
  );
}
