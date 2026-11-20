import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { prisma } from '../db.js';
import { applyPostRenderEnhance, type RenderEnhancePayload } from './render-enhance.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';

/** Credit cost for viewport capture + AI enhance (no Blender). */
export function computeAiViewportCreditCost(): number {
  return env.RENDER_CREDIT_AI_VIEWPORT;
}

export async function saveViewportCapture(jobId: string, dataUrl: string): Promise<string> {
  const m = dataUrl.match(/^data:image\/(\w+);base64,(.+)$/s);
  const ext = m?.[1] === 'jpeg' || m?.[1] === 'jpg' ? 'jpg' : 'png';
  const b64 = (m?.[2] ?? dataUrl).replace(/\s/g, '');
  const buf = Buffer.from(b64, 'base64');
  if (buf.byteLength < 50) throw new Error('Viewport capture too small');
  if (buf.byteLength > 4_000_000) throw new Error('Viewport capture exceeds 4 MB');

  const dir = path.join(path.resolve(env.UPLOAD_DIR), 'renders');
  await fs.mkdir(dir, { recursive: true });
  const fileName = `${jobId}-viewport.${ext}`;
  await fs.writeFile(path.join(dir, fileName), buf);
  return `/uploads/renders/${fileName}`;
}

/** Process a viewport grab inline — no Blender queue. Preview does not enhance. */
export async function processAiViewportRender(args: {
  jobId: string;
  designId: string;
  orgId: string;
  viewportImageDataUrl: string;
  payload: RenderEnhancePayload;
}): Promise<void> {
  const intent = args.payload.intent === 'enhance' ? 'enhance' : 'preview';
  let rawUrl: string | undefined;
  try {
    await prisma.renderJob.update({
      where: { id: args.jobId },
      data: { status: 'running' },
    });

    rawUrl = await saveViewportCapture(args.jobId, args.viewportImageDataUrl);
    const applied =
      intent === 'preview'
        ? { outputUrl: rawUrl, enhanceMeta: undefined }
        : await applyPostRenderEnhance({
            jobId: args.jobId,
            designId: args.designId,
            outputUrl: rawUrl,
            payload: { ...args.payload, intent },
            orgId: args.orgId,
          });

    const prior = await prisma.renderJob.findUnique({
      where: { id: args.jobId },
      select: { payload: true },
    });
    const mergedPayload = {
      ...((prior?.payload && typeof prior.payload === 'object' ? prior.payload : {}) as object),
      kind: 'ai_viewport',
      ...args.payload,
      intent,
      ...(applied.enhanceMeta ?? {}),
    };

    await prisma.renderJob.update({
      where: { id: args.jobId },
      data: {
        status: 'done',
        outputUrl: applied.outputUrl,
        payload: mergedPayload as object,
      },
    });

    const job = await prisma.renderJob.findUnique({ where: { id: args.jobId } });
    if (job) {
      void scheduleWebhookDeliveries(job.orgId, 'render.done', {
        jobId: job.id,
        designId: job.designId,
        kind: job.kind,
        outputUrl: applied.outputUrl,
      });
    }
  } catch (err) {
    logger.error({ err, jobId: args.jobId }, 'ai viewport render failed');
    await prisma.renderJob
      .update({
        where: { id: args.jobId },
        data: {
          status: 'failed',
          error: String(err).slice(0, 1000),
          ...(rawUrl ? { outputUrl: rawUrl } : {}),
        },
      })
      .catch(() => undefined);
  }
}
