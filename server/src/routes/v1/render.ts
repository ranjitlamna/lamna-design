import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { BadRequest, Conflict, NotFound, Unauthorized } from '../../errors.js';
import { enqueueRender } from '../../services/render-queue.service.js';
import * as audit from '../../services/audit.service.js';
import { logOpsEvent } from '../../services/observability.service.js';
import { env } from '../../config/env.js';
import {
  computeRenderCreditCost,
  renderCreditsPricingMatrix,
  type RenderEngine,
} from '../../services/render-pricing.service.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

const LightingSchema = z
  .object({
    timeOfDay: z.enum(['dawn', 'noon', 'dusk', 'night']).optional(),
    hdri: z.string().max(200).optional(),
    hdriStrength: z.number().min(0).max(20).optional(),
    exposure: z.number().min(-10).max(10).optional(),
    sun: z
      .object({
        azimuthDeg: z.number().min(0).max(360),
        elevationDeg: z.number().min(-90).max(90),
        strength: z.number().min(0).max(50),
        color: z.string().max(16).optional(),
      })
      .optional(),
  })
  .optional();

const CreateSchema = z.object({
  designId: z.string().min(1).max(128),
  kind: z.enum(['still_4k', 'panorama_360']),
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']).optional(),
  lighting: LightingSchema,
  /** 360° equirectangular width tier; larger panos cost more credits. */
  panoResolution: z.enum(['4k', '6k', '8k']).optional(),
});

/** Persisted on `RenderJob.payload` for retry. */
const RenderPayloadSchema = z.object({
  kind: z.enum(['still_4k', 'panorama_360']),
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']).default('eevee'),
  lighting: LightingSchema.optional(),
  panoResolution: z.enum(['4k', '6k', '8k']).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await prisma.renderJob.findMany({
      where: { orgId: user.orgId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ items });
  })
);

router.get(
  '/credits',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const credits =
      (await prisma.renderCredits.findUnique({ where: { orgId: user.orgId } })) ??
      (await prisma.renderCredits.create({ data: { orgId: user.orgId } }));
    const firstOfMonth = new Date();
    firstOfMonth.setUTCDate(1);
    firstOfMonth.setUTCHours(0, 0, 0, 0);
    const usedAgg = await prisma.renderJob.aggregate({
      where: {
        orgId: user.orgId,
        createdAt: { gte: firstOfMonth },
        kind: { in: ['still_4k', 'panorama_360'] },
      },
      _sum: { creditCost: true },
    });
    const renderCreditsSpentThisMonth = usedAgg._sum.creditCost ?? 0;
    const freeAllow = env.RENDER_FREE_CREDITS_PER_MONTH;
    const freeAttributed = Math.min(freeAllow, renderCreditsSpentThisMonth);
    const aboveFree = Math.max(0, renderCreditsSpentThisMonth - freeAllow);
    res.json({
      balance: credits.balance,
      pricing: renderCreditsPricingMatrix(),
      freeCreditsPerMonth: freeAllow,
      /** Sum of `creditCost` for still + pano jobs this calendar month (UTC). */
      renderCreditsSpentThisMonth,
      /** Min(plan free pool, month spend) — for marketing "free tier" display. */
      freeTierAttributedThisMonth: freeAttributed,
      /** Part of the monthly spend that exceeds the free plan allowance (for copy). */
      paidCreditsAttributedThisMonth: aboveFree,
    });
  })
);

router.post(
  '/',
  validateBody(CreateSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateSchema.parse(req.body);
    const design = await prisma.design.findFirst({
      where: { id: body.designId, orgId: user.orgId },
      select: { id: true },
    });
    if (!design) throw NotFound('Design not found');

    const engine: RenderEngine = body.engine ?? 'eevee';
    const panoResolution =
      body.kind === 'panorama_360' ? (body.panoResolution ?? '4k') : undefined;
    const cost = computeRenderCreditCost({
      kind: body.kind,
      engine,
      ...(panoResolution ? { panoResolution } : {}),
    });
    const credits =
      (await prisma.renderCredits.findUnique({ where: { orgId: user.orgId } })) ??
      (await prisma.renderCredits.create({ data: { orgId: user.orgId } }));
    if (credits.balance < cost) throw Conflict('Insufficient render credits');

    const payload = RenderPayloadSchema.parse({
      kind: body.kind,
      engine,
      lighting: body.lighting,
      panoResolution,
    });

    const job = await prisma.$transaction(async (tx) => {
      await tx.renderCredits.update({
        where: { orgId: user.orgId },
        data: { balance: { decrement: cost } },
      });
      return tx.renderJob.create({
        data: {
          orgId: user.orgId,
          designId: design.id,
          kind: body.kind,
          status: 'queued',
          creditCost: cost,
          payload: payload as object,
        },
      });
    });

    await enqueueRender({
      jobId: job.id,
      kind: body.kind,
      designId: design.id,
      engine,
      lighting: body.lighting,
      panoResolution,
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'render.enqueue',
      subjectType: 'RenderJob',
      subjectId: job.id,
      meta: { kind: body.kind, cost, engine, panoResolution: body.panoResolution ?? null },
    });
    logOpsEvent('render', 'enqueue', {
      orgId: user.orgId,
      designId: design.id,
      jobId: job.id,
      kind: body.kind,
      cost,
    });
    res.status(202).json(job);
  })
);

router.get(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const job = await prisma.renderJob.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!job) throw NotFound('Render job not found');
    res.json(job);
  })
);

/**
 * Re-enqueue a **failed** job using its stored `payload` (credits charged again).
 */
router.post(
  '/:id/retry',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const old = await prisma.renderJob.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!old) throw NotFound('Render job not found');
    if (old.status !== 'failed') throw BadRequest('Only failed jobs can be retried');

    const raw = old.payload;
    const parsed = RenderPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      throw BadRequest('This job has no stored render settings; enqueue a new render instead.');
    }
    const p = parsed.data;
    const engine: RenderEngine = p.engine ?? 'eevee';
    const panoResolution =
      p.kind === 'panorama_360' ? (p.panoResolution ?? '4k') : undefined;
    const cost = computeRenderCreditCost({
      kind: p.kind,
      engine,
      ...(panoResolution ? { panoResolution } : {}),
    });
    const credits =
      (await prisma.renderCredits.findUnique({ where: { orgId: user.orgId } })) ??
      (await prisma.renderCredits.create({ data: { orgId: user.orgId } }));
    if (credits.balance < cost) throw Conflict('Insufficient render credits');

    const payload = RenderPayloadSchema.parse({
      ...p,
      engine,
      panoResolution,
    });

    const job = await prisma.$transaction(async (tx) => {
      await tx.renderCredits.update({
        where: { orgId: user.orgId },
        data: { balance: { decrement: cost } },
      });
      return tx.renderJob.create({
        data: {
          orgId: user.orgId,
          designId: old.designId,
          kind: p.kind,
          status: 'queued',
          creditCost: cost,
          payload: payload as object,
        },
      });
    });

    await enqueueRender({
      jobId: job.id,
      kind: p.kind,
      designId: old.designId,
      engine,
      lighting: p.lighting,
      panoResolution,
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'render.retry',
      subjectType: 'RenderJob',
      subjectId: job.id,
      meta: { fromJobId: old.id, kind: p.kind, cost },
    });
    logOpsEvent('render', 'retry', {
      orgId: user.orgId,
      designId: old.designId,
      jobId: job.id,
      fromJobId: old.id,
      cost,
    });
    res.status(202).json(job);
  })
);

export default router;
