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
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { renderWithBlender, blenderEnabled } from '../services/blender-renderer.js';
import { convertWithBlender } from '../services/blender-convert.js';
import { prisma } from '../db.js';
import type { Prisma } from '@prisma/client';
import path from 'node:path';
import { recordMesUsage } from '../services/mes-usage.service.js';
import { scheduleWebhookDeliveries } from '../services/webhook-delivery.service.js';
import {
  enhanceRenderedImage,
  uploadsPathFromUrl,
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

  // @ts-expect-error optional dependency
  const { Worker, QueueEvents } = await import('bullmq');
  // @ts-expect-error optional dependency
  const IORedis = (await import('ioredis')).default;
  const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

  type WorkerJob = {
    id: string;
    data: {
      jobId: string;
      designId: string;
      kind:
        | 'still_4k'
        | 'panorama_360'
        | 'import_skp'
        | 'import_blend'
        | 'import_ifc'
        | 'export_blend';
      engine?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
      lighting?: {
        timeOfDay?: 'dawn' | 'noon' | 'dusk' | 'night';
        hdri?: string;
        hdriStrength?: number;
        exposure?: number;
        sun?: { azimuthDeg: number; elevationDeg: number; strength: number; color?: string };
      };
      panoResolution?: '4k' | '6k' | '8k';
      /** For converter jobs: absolute path of the upload to convert. */
      inputPath?: string;
      /** For converter jobs: filename hint (no directory). */
      outputBasename?: string;
    };
  };

  const worker = new Worker(
    'renders',
    async (job: WorkerJob) => {
      logger.info({ jobId: job.data.jobId, kind: job.data.kind }, 'render-worker: started');
      await prisma.renderJob
        .update({ where: { id: job.data.jobId }, data: { status: 'running' } })
        .catch(() => undefined);

      let outputUrl: string;
      let enhanceMeta: Record<string, unknown> | undefined;
      let priorPayload: unknown;
      if (job.data.kind === 'still_4k' || job.data.kind === 'panorama_360') {
        ({ outputUrl } = await renderWithBlender({
          jobId: job.data.jobId,
          designId: job.data.designId,
          kind: job.data.kind,
          engine: job.data.engine,
          lighting: job.data.lighting,
          panoResolution: job.data.panoResolution,
        }));

        if (env.RENDER_AI_ENHANCE) {
          const row = await prisma.renderJob.findUnique({
            where: { id: job.data.jobId },
            select: { orgId: true, payload: true },
          });
          priorPayload = row?.payload;
          const fsPath = uploadsPathFromUrl(outputUrl);
          const payloadObj =
            row?.payload && typeof row.payload === 'object'
              ? (row.payload as { useProjectMaterials?: boolean })
              : undefined;
          if (row?.orgId && fsPath) {
            const enh = await enhanceRenderedImage({
              inputPath: fsPath,
              jobId: job.data.jobId,
              orgId: row.orgId,
              designId: job.data.designId,
              useProjectMaterials: payloadObj?.useProjectMaterials ?? true,
            });
            enhanceMeta = {
              aiEnhance: {
                enhanced: enh.enhanced,
                note: enh.note,
                originalOutputUrl: outputUrl,
              },
            };
            if (enh.enhanced && enh.outputPath !== fsPath) {
              const rel = path.relative(path.resolve(env.UPLOAD_DIR), enh.outputPath);
              outputUrl = `/uploads/${rel.replace(/\\/g, '/')}`;
            }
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

      const finished = await prisma.renderJob
        .update({
          where: { id: job.data.jobId },
          data: {
            status: 'done',
            outputUrl,
            ...(enhanceMeta
              ? {
                  payload: {
                    ...((priorPayload && typeof priorPayload === 'object' ? priorPayload : {}) as object),
                    ...enhanceMeta,
                  } as Prisma.InputJsonValue,
                }
              : {}),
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
        });
      }
      return { outputUrl };
    },
    { connection, concurrency: 1 }
  );

  worker.on('failed', async (job: { data?: { jobId?: string } } | undefined, err: Error) => {
    logger.error({ err, jobId: job?.data?.jobId }, 'render-worker: job failed');
    if (job?.data?.jobId) {
      const failed = await prisma.renderJob
        .update({
          where: { id: job.data.jobId },
          data: { status: 'failed', error: String(err).slice(0, 1000) },
        })
        .catch(() => null);
      if (failed) {
        void recordMesUsage({
          orgId: failed.orgId,
          kind: 'render.failed',
          subjectId: failed.id,
          quantity: 0,
          meta: { designId: failed.designId, error: String(err).slice(0, 200) },
        });
        void scheduleWebhookDeliveries(failed.orgId, 'render.failed', {
          jobId: failed.id,
          designId: failed.designId,
          kind: failed.kind,
          error: String(err).slice(0, 200),
        });
      }
    }
  });

  const events = new QueueEvents('renders', { connection });
  events.on('completed', ({ jobId }: { jobId: string }) => {
    logger.info({ jobId }, 'render-worker: completed');
  });

  logger.info('render-worker: ready, waiting for jobs');
}

main().catch((err) => {
  logger.error({ err }, 'render-worker fatal');
  process.exit(1);
});
