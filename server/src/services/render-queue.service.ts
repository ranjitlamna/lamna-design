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
import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { bullMqConnection } from '../lib/redisConnection.js';
import { logger } from '../logger.js';
import { blenderEnabled, renderWithBlender, type BlenderLighting } from './blender-renderer.js';
import { blenderConvertEnabled, convertWithBlender } from './blender-convert.js';
import { renderTimeoutMs, type BlenderStillKind } from './render-kinds.js';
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
  lighting?: BlenderLighting;
  /** 360° pano horizontal resolution tier (passed to `blender-render.py`). */
  panoResolution?: '4k' | '6k' | '8k';
  roomId?: string;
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
    await markRenderFailed(jobId, new Error(`Render output missing on disk: ${outputUrl}`));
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
      where: { id: jobId, status: 'running' },
      data: {
        status: 'done',
        outputUrl,
        ...(mergedPayload ? { payload: mergedPayload as object } : {}),
      },
    })
    .catch(() => null);
  if (job) await fanoutRenderNotification(job, 'render.done', outputUrl);
}

export async function markRenderFailed(jobId: string, err: unknown, observed?: { status: string; updatedAt: Date }) {
  try {
    const prior = await prisma.renderJob.findUnique({
      where: { id: jobId },
      select: { orgId: true, status: true, designId: true, kind: true, payload: true },
    });
    if (!prior || (prior.status !== 'queued' && prior.status !== 'running')) return;
    const errMsg = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    const refund = refundablePurchasedDebit(prior.payload);
    const changed = await prisma.$transaction(async (tx) => {
      const updated = await tx.renderJob.updateMany({
        where: { id: jobId, status: { in: ['queued', 'running'] }, ...observed },
        data: { status: 'failed', error: errMsg },
      });
      if (updated.count && refund > 0) {
        await tx.renderCredits.upsert({
          where: { orgId: prior.orgId },
          create: { orgId: prior.orgId, balance: refund },
          update: { balance: { increment: refund } },
        });
      }
      return updated.count;
    });
    if (!changed) return;
    await fanoutRenderNotification(
      { id: jobId, orgId: prior.orgId, designId: prior.designId, kind: prior.kind },
      'render.failed', undefined, errMsg
    );
    return prior;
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
  outputUrl?: string,
  error?: string,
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
    ...(error && { error }),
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
          roomId: params.roomId,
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
        await markRenderFailed(params.jobId, err);
      }
    });
  }
}

class InlineBlenderQueue implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    setImmediate(async () => {
      try {
        await markRunning(params.jobId);
        const { outputUrl, renderCompute, meteredExposure, softboxMeter, resolvedWhiteBalance, resolvedDaylightBalance, shotBlend, shotExr } = await renderWithBlender(params);
        const computeMeta = {
          ...(renderCompute && { renderCompute }),
          ...(meteredExposure !== undefined && { meteredExposure }),
          ...(softboxMeter && { softboxMeter }),
          ...(resolvedWhiteBalance && { resolvedWhiteBalance }),
          ...(resolvedDaylightBalance && { resolvedDaylightBalance }),
          ...(shotBlend && { shotBlend }),
          ...(shotExr && { shotExr }),
        };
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
          await markDone(params.jobId, applied.outputUrl, { ...applied.enhanceMeta, ...computeMeta });
          return;
        }
        await markDone(params.jobId, outputUrl, computeMeta);
      } catch (err) {
        logger.error({ err, jobId: params.jobId }, 'inline blender render failed');
        await markRenderFailed(params.jobId, err);
      }
    });
  }
}

class BullMQAdapter implements QueueAdapter {
  async enqueue(params: EnqueueParams): Promise<void> {
    try {
      await enqueueBullMq(params);
    } catch (err) {
      logger.warn({ err }, 'BullMQ enqueue failed - falling back');
      const fallback: QueueAdapter = blenderEnabled()
        ? new InlineBlenderQueue()
        : new CpuPreviewQueue();
      await fallback.enqueue(params);
    }
  }
}

async function enqueueBullMq(params: EnqueueParams | EnqueueConvertParams) {
  if (!env.REDIS_URL) throw new Error('REDIS_URL missing');
  const queue = new Queue('renders', { connection: bullMqConnection(env.REDIS_URL) });
  try {
    await queue.add(params.kind, params, { jobId: params.jobId });
  } finally {
    await queue.close().catch(() => undefined);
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

/** Reap abandoned jobs. BullMQ owns the lifecycle while a job is still queued or running there. */
export async function reapStaleRenderJobs(orgId: string): Promise<number> {
  const now = Date.now();
  const hqTimeoutMs = renderTimeoutMs('still_4k', env.BLENDER_TIMEOUT_MS, env.BLENDER_HQ_TIMEOUT_MS);
  const cutoff = new Date(now - Math.min(env.BLENDER_TIMEOUT_MS, hqTimeoutMs));
  const candidates = (after?: string) => prisma.renderJob.findMany({
    where: {
      orgId,
      status: { in: ['queued', 'running'] },
      updatedAt: { lt: cutoff },
    },
    select: { id: true, status: true, updatedAt: true, kind: true, payload: true },
    orderBy: { id: 'asc' },
    ...(after && { cursor: { id: after }, skip: 1 }),
    take: 50,
  });
  const stale: { id: string; status: string; updatedAt: Date }[] = [];
  let cursor: string | undefined;
  while (stale.length < 50) {
    const batch = await candidates(cursor);
    for (const row of batch) {
      const saved = row.payload as { destination?: string; engine?: string; lighting?: { cyclesDetail?: boolean } } | null;
      // A missing override can inherit the pinned design's detailed lighting. Allow its worker to finish.
      const ttl = saved?.destination === 'local' ? 2 * 60 * 60 * 1000 : renderTimeoutMs(row.kind, env.BLENDER_TIMEOUT_MS, env.BLENDER_HQ_TIMEOUT_MS,
        saved?.engine, saved?.lighting?.cyclesDetail ?? true);
      if (row.updatedAt.getTime() < now - ttl) {
        const { id, status, updatedAt } = row;
        stale.push({ id, status, updatedAt });
      }
      if (stale.length === 50) break;
    }
    if (batch.length < 50) break;
    cursor = batch[batch.length - 1]!.id;
  }
  const live = new Set<string>();
  if (env.REDIS_URL && stale.length) {
    const redis = new Queue('renders', { connection: {
      ...bullMqConnection(env.REDIS_URL), maxRetriesPerRequest: 1, connectTimeout: 1000,
      enableOfflineQueue: false, retryStrategy: () => null,
    } });
    redis.on('error', err => logger.warn({ err }, 'Could not inspect waiting render jobs'));
    try {
      await Promise.all(stale.map(async job => {
        const status = await redis.getJobState(job.id);
        if (['waiting', 'prioritized', 'delayed', 'waiting-children', 'active'].includes(status)) live.add(job.id);
      }));
    } catch (err) {
      logger.warn({ err }, 'Could not inspect waiting render jobs');
      // The queue may still own these jobs during a brief Redis outage.
      stale.forEach(job => live.add(job.id));
    } finally {
      await redis.close().catch(() => undefined);
    }
  }
  let reaped = 0;
  for (const { id, status, updatedAt } of stale) {
    if (!live.has(id) && await markRenderFailed(id, new Error('Render worker stopped responding. Retry the saved shot.'),
      { status, updatedAt })) reaped++;
  }
  return reaped;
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
      await enqueueBullMq(params);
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
        await markRenderFailed(params.jobId, err);
      }
    });
    return;
  }
  // No Blender on this host — converting .skp/.blend/.ifc genuinely requires
  // it, so fail honestly instead of pretending the conversion succeeded.
  await markRenderFailed(
    params.jobId,
    new Error(
      'Asset conversion requires Blender. Configure BLENDER_PATH (and optionally REDIS_URL for queued workers).'
    )
  );
}
