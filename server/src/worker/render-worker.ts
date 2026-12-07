/**
 * Standalone BullMQ render worker.
 *
 * Run with:
 *
 *     node --import tsx/esm src/worker/render-worker.ts
 *
 * (or compile + node dist/worker/render-worker.js).
 *
 * Picks jobs off the `renders` queue and shells out to Blender headless.
 * Requires both `REDIS_URL` and `BLENDER_PATH` to be configured.
 */
import { QueueEvents, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { bullMqConnection } from '../lib/redisConnection.js';
import { logger } from '../logger.js';
import { renderWithBlender, blenderEnabled, probeCyclesDevice, type RenderEngine } from '../services/blender-renderer.js';
import { CYCLES_WORKER_NAME } from '../services/render-worker-health.service.js';
import { markRenderFailed } from '../services/render-queue.service.js';
import { buildReleaseManifest, renderDonePayload } from '../services/release-manifest.js';
import { convertWithBlender } from '../services/blender-convert.js';
import { prisma } from '../db.js';
import type { Prisma } from '@prisma/client';
import path from 'node:path';
import { availableParallelism } from 'node:os';
import { recordMesUsage } from '../services/mes-usage.service.js';
import { scheduleWebhookDeliveries } from '../services/webhook-delivery.service.js';
import {
  applyPostRenderEnhance,
} from '../services/render-enhance.service.js';

async function main() {
  if (!env.REDIS_URL) {
    logger.error('REDIS_URL is required to run the render worker');
    process.exit(1);
  }
  if (!blenderEnabled()) {
    logger.error('BLENDER_PATH is required to run the render worker');
    process.exit(1);
  }

  const connection = bullMqConnection(env.REDIS_URL);
  const cyclesDevice = await probeCyclesDevice();
  const concurrency = env.RENDER_WORKER_CONCURRENCY;
  const threadsPerRender = Math.max(1, Math.floor(availableParallelism() / concurrency));

  const worker = new Worker(
    'renders',
    async (job) => {
      const jobId = job.data.jobId;
      const started = await prisma.renderJob.updateMany({
        where: { id: jobId, status: { in: ['queued', 'running'] } },
        data: { status: 'running' },
      });
      // BullMQ may replay a job after losing its lock, even after the image
      // and its receipt were saved. Preserve the terminal result on replay.
      if (!started.count) {
        return prisma.renderJob.findUnique({ where: { id: jobId }, select: { outputUrl: true } });
      }
      logger.info({ jobId: job.data.jobId, kind: job.data.kind }, 'render-worker: started');

      let outputUrl: string;
      let renderCompute: RenderEngine | undefined;
      let meteredExposure: number | undefined;
      let softboxMeter: Awaited<ReturnType<typeof renderWithBlender>>['softboxMeter'];
      let resolvedWhiteBalance: Awaited<ReturnType<typeof renderWithBlender>>['resolvedWhiteBalance'];
      let resolvedDaylightBalance: Awaited<ReturnType<typeof renderWithBlender>>['resolvedDaylightBalance'];
      let shotBlend: Awaited<ReturnType<typeof renderWithBlender>>['shotBlend'];
      let shotExr: Awaited<ReturnType<typeof renderWithBlender>>['shotExr'];
      let enhanceMeta: Record<string, unknown> | undefined;
      let priorPayload: unknown;
      if (
        job.data.kind === 'still_hd' ||
        job.data.kind === 'still_fhd' ||
        job.data.kind === 'still_4k' ||
        job.data.kind === 'panorama_360'
      ) {
        ({ outputUrl, renderCompute, meteredExposure, softboxMeter, resolvedWhiteBalance, resolvedDaylightBalance, shotBlend, shotExr } = await renderWithBlender({
          jobId: job.data.jobId,
          designId: job.data.designId,
          designVersionId: job.data.designVersionId,
          kind: job.data.kind,
          engine: job.data.engine,
          lighting: job.data.lighting,
          panoResolution: job.data.panoResolution,
          roomId: job.data.roomId,
          camera: job.data.camera,
          threads: threadsPerRender,
        }));

        if (env.RENDER_AI_ENHANCE) {
          const row = await prisma.renderJob.findUnique({
            where: { id: job.data.jobId },
            select: { orgId: true, payload: true },
          });
          priorPayload = row?.payload;
          if (row?.orgId) {
            const applied = await applyPostRenderEnhance({
              jobId: job.data.jobId,
              designId: job.data.designId,
              outputUrl,
              payload: row.payload,
              orgId: row.orgId,
            });
            outputUrl = applied.outputUrl;
            enhanceMeta = applied.enhanceMeta;
          }
        }
      } else {
        const inputPath = job.data.inputPath;
        if (!inputPath) {
          throw new Error(`Converter job ${job.data.jobId} missing inputPath`);
        }
        const result = await convertWithBlender({
          mode: job.data.kind,
          inputPath,
          outputBasename: job.data.outputBasename || path.basename(inputPath),
        });
        outputUrl = result.outputUrl;
      }

      const workerBuildId = buildReleaseManifest().releaseIdentity;
      const stored = priorPayload && typeof priorPayload === 'object'
        ? priorPayload
        : (await prisma.renderJob.findUnique({ where: { id: job.data.jobId }, select: { payload: true } }))?.payload;
      const finished = await prisma.renderJob
        .update({
          where: { id: jobId, status: 'running' },
          data: {
            status: 'done',
            outputUrl,
            payload: renderDonePayload(stored, {
              ...enhanceMeta,
              ...(renderCompute ? { renderCompute } : {}),
              ...(meteredExposure !== undefined && { meteredExposure }),
              ...(softboxMeter && { softboxMeter }),
              ...(resolvedWhiteBalance && { resolvedWhiteBalance }),
              ...(resolvedDaylightBalance && { resolvedDaylightBalance }),
              ...(shotBlend && { shotBlend }),
              ...(shotExr && { shotExr }),
            }, workerBuildId, workerBuildId) as Prisma.InputJsonValue,
          },
        })
        .catch(() => null);
      if (finished) {
        void recordMesUsage({
          orgId: finished.orgId,
          kind: 'render.done',
          subjectId: finished.id,
          quantity: finished.creditCost ?? 1,
          meta: { designId: finished.designId, kind: job.data.kind, engine: job.data.engine },
        });
        void scheduleWebhookDeliveries(finished.orgId, 'render.done', {
          jobId: finished.id,
          designId: finished.designId,
          kind: job.data.kind,
          outputUrl,
          workerBuildId,
        });
      }
      return { outputUrl };
    },
    {
      connection,
      concurrency,
      name: CYCLES_WORKER_NAME + cyclesDevice,
      // Browser previews and native renders can saturate a workstation. Give
      // the worker room to renew its lease during a temporary CPU stall.
      lockDuration: 120_000,
      lockRenewTime: 15_000,
    }
  );

  worker.on('failed', async (job: { data?: { jobId?: string } } | undefined, err: Error) => {
    logger.error({ err, jobId: job?.data?.jobId }, 'render-worker: job failed');
    if (job?.data?.jobId) {
      const failed = await markRenderFailed(job.data.jobId, err);
      if (failed) {
        void recordMesUsage({
          orgId: failed.orgId,
          kind: 'render.failed',
          subjectId: job.data.jobId,
          quantity: 0,
          meta: { designId: failed.designId, error: String(err).slice(0, 200) },
        });
      }
    }
  });

  const events = new QueueEvents('renders', { connection });
  events.on('completed', ({ jobId }: { jobId: string }) => {
    logger.info({ jobId }, 'render-worker: completed');
  });

  logger.info({ cyclesDevice, concurrency, threadsPerRender }, 'render-worker: ready, waiting for jobs');
}

main().catch((err) => {
  logger.error({ err }, 'render-worker fatal');
  process.exit(1);
});
