import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { BadRequest, Conflict, NotFound, Unauthorized, UnprocessableEntity } from '../../errors.js';
import { enqueueRender, assertOrgRenderCapacity, reapStaleRenderJobs } from '../../services/render-queue.service.js';
import { getRenderWorkerHealth } from '../../services/render-worker-health.service.js';
import * as audit from '../../services/audit.service.js';
import { logOpsEvent } from '../../services/observability.service.js';
import { env } from '../../config/env.js';
import {
  computeRenderCreditCost,
  renderCreditsPricingMatrix,
  retryChargesAgain,
  retryAlreadyReplaced,
  retryReplacementKey,
  type RenderEngine,
  utcMonthStart,
  remainingFreeCredits,
  splitRenderCharge,
  freeCreditsPerUser,
} from '../../services/render-pricing.service.js';
import { refineRenderedImage, publicUrlFromAbsolute } from '../../services/render-refine.service.js';
import { aiEnhanceReady, uploadsPathFromUrl } from '../../services/render-enhance.service.js';
import {
  computeAiViewportCreditCost,
  processAiViewportRender,
} from '../../services/ai-viewport-render.service.js';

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
  designRevision: z.number().int().positive().optional(),
  kind: z.enum(['still_hd', 'still_fhd', 'still_4k', 'panorama_360']),
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']).optional(),
  lighting: LightingSchema,
  /** 360° equirectangular width tier; larger panos cost more credits. */
  panoResolution: z.enum(['4k', '6k', '8k']).optional(),
  /** T11.3 — inject cutlist/material slugs into AI enhance prompt (default on). */
  useProjectMaterials: z.boolean().optional(),
  /** Optional style direction for AI enhance (SketchUp-style prompt). */
  stylePrompt: z.string().max(500).optional(),
  /** Reference mood-board image as data URL (JPEG/PNG, max ~400 KB). */
  referenceImageDataUrl: z.string().max(500_000).optional(),
  roomId: z.string().min(1).max(128).optional(),
  /** Viewport pose from Preview3D (metres, Blender Z-up after client convert). */
  camera: z
    .object({
      pos: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(10).max(120),
    })
    .optional(),
});

/** Persisted on `RenderJob.payload` for retry. */
const RenderPayloadSchema = z.object({
  roomId: z.string().min(1).max(128).optional(),
  kind: z.enum(['still_hd', 'still_fhd', 'still_4k', 'panorama_360']),
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']).default('eevee'),
  lighting: LightingSchema.optional(),
  panoResolution: z.enum(['4k', '6k', '8k']).optional(),
  useProjectMaterials: z.boolean().optional(),
  stylePrompt: z.string().max(500).optional(),
  referenceImageDataUrl: z.string().max(500_000).optional(),
  camera: z
    .object({
      pos: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(10).max(120),
    })
    .optional(),
  /** DesignVersion frozen at enqueue so a later save cannot change the render. */
  designVersionId: z.string().min(1).max(128).optional(),
  /** Purchased-pool portion of `creditCost`. Refunds return only this amount. */
  purchasedDebit: z.number().int().min(0).optional(),
  /** Failed job this replacement pays for. A second retry of the same job returns this row. */
  retryOf: z.string().min(1).max(128).optional(),
});

const RENDER_KINDS_FOR_FREE = ['still_hd', 'still_fhd', 'still_4k', 'panorama_360', 'ai_viewport'] as const;

async function purchasedDebitOrThrow(orgId: string, userId: string, cost: number): Promise<number> {
  const credits =
    (await prisma.renderCredits.findUnique({ where: { orgId } })) ??
    (await prisma.renderCredits.create({ data: { orgId } }));
  const usedAgg = await prisma.renderJob.aggregate({
    where: {
      orgId,
      createdByUserId: userId,
      createdAt: { gte: utcMonthStart() },
      status: { not: 'failed' },
      kind: { in: [...RENDER_KINDS_FOR_FREE] },
    },
    _sum: { creditCost: true },
  });
  const { fromPurchased } = splitRenderCharge(cost, usedAgg._sum.creditCost ?? 0);
  if (credits.balance < fromPurchased) throw Conflict('Insufficient render credits');
  return fromPurchased;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const designId =
      typeof req.query.designId === 'string' && req.query.designId.trim()
        ? req.query.designId.trim()
        : undefined;
    const items = await prisma.renderJob.findMany({
      where: { orgId: user.orgId, ...(designId ? { designId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: designId ? 50 : 200,
    });
    res.json({ items });
  })
);

router.get(
  '/worker-health',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    res.json(await getRenderWorkerHealth());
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
    const firstOfMonth = utcMonthStart();
    const usedAgg = await prisma.renderJob.aggregate({
      where: {
        orgId: user.orgId,
        createdByUserId: user.id,
        createdAt: { gte: firstOfMonth },
        status: { not: 'failed' },
        kind: { in: ['still_hd', 'still_fhd', 'still_4k', 'panorama_360', 'ai_viewport'] },
      },
      _sum: { creditCost: true },
    });
    const renderCreditsSpentThisMonth = usedAgg._sum.creditCost ?? 0;
    const freeAllow = freeCreditsPerUser();
    const freeRemaining = remainingFreeCredits(renderCreditsSpentThisMonth, freeAllow);
    const freeAttributed = Math.min(freeAllow, renderCreditsSpentThisMonth);
    const aboveFree = Math.max(0, renderCreditsSpentThisMonth - freeAllow);
    res.json({
      balance: credits.balance + freeRemaining,
      purchasedBalance: credits.balance,
      pricing: renderCreditsPricingMatrix(),
      freeCreditsPerMonth: env.RENDER_FREE_CREDITS_PER_MONTH,
      freeCreditsPerUser: freeAllow,
      /** Sum of `creditCost` for this user's still + pano jobs this calendar month (UTC). */
      renderCreditsSpentThisMonth,
      /** Min(user free pool, month spend) — for marketing "free tier" display. */
      freeTierAttributedThisMonth: freeAttributed,
      freeRemaining,
      /** Part of the monthly spend that exceeds the free plan allowance (for copy). */
      paidCreditsAttributedThisMonth: aboveFree,
      /** True only when enhance flag, Plus secret, and a non-sharp provider are all set. */
      aiEnhanceReady: aiEnhanceReady(),
    });
  })
);

const AiViewportSchema = z.object({
  designId: z.string().min(1).max(128),
  designRevision: z.number().int().positive().optional(),
  viewportImageDataUrl: z.string().max(4_000_000),
  useProjectMaterials: z.boolean().optional(),
  stylePrompt: z.string().max(500).optional(),
  referenceImageDataUrl: z.string().max(500_000).optional(),
  sceneLabel: z.string().max(120).optional(),
  /** Omitted requests are previews: free, no enhance. */
  intent: z.enum(['preview', 'enhance']).optional(),
});

/** Viewport grab. `intent=enhance` charges only when a real provider is configured. */
router.post(
  '/ai-viewport',
  validateBody(AiViewportSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = AiViewportSchema.parse(req.body);
    const design = await prisma.design.findFirst({
      where: { id: body.designId, orgId: user.orgId },
      select: { id: true, currentVersionId: true },
    });
    if (!design) throw NotFound('Design not found');

    const intent: 'preview' | 'enhance' = body.intent === 'enhance' ? 'enhance' : 'preview';
    if (intent === 'enhance' && !aiEnhanceReady()) {
      throw UnprocessableEntity(
        'AI enhance needs RENDER_AI_ENHANCE, LAMNAPLUS_WEBHOOK_SECRET, and a provider other than sharp',
      );
    }
    let designVersionId = design.currentVersionId;
    if (intent === 'enhance' && body.useProjectMaterials !== false) {
      if (body.designRevision !== undefined) {
        const version = await prisma.designVersion.findUnique({
          where: { designId_revision: { designId: design.id, revision: body.designRevision } },
          select: { id: true },
        });
        designVersionId = version?.id ?? null;
      }
      if (!designVersionId) throw Conflict('Save the design before enhancing it with project materials');
    }
    const cost = intent === 'enhance' ? computeAiViewportCreditCost() : 0;
    const fromPurchased = await purchasedDebitOrThrow(user.orgId, user.id, cost);

    const payload = {
      kind: 'ai_viewport' as const,
      intent,
      ...(designVersionId ? { designVersionId } : {}),
      useProjectMaterials: body.useProjectMaterials ?? true,
      stylePrompt: body.stylePrompt,
      referenceImageDataUrl: body.referenceImageDataUrl,
      sceneLabel: body.sceneLabel,
      purchasedDebit: fromPurchased,
    };

    const job = await prisma.$transaction(async (tx) => {
      if (fromPurchased > 0) {
        await tx.renderCredits.update({
          where: { orgId: user.orgId },
          data: { balance: { decrement: fromPurchased } },
        });
      }
      return tx.renderJob.create({
        data: {
          orgId: user.orgId,
          designId: design.id,
          kind: 'ai_viewport',
          status: 'queued',
          creditCost: cost,
          payload: payload as object,
          createdByUserId: user.id,
        },
      });
    });

    setImmediate(() => {
      void processAiViewportRender({
        jobId: job.id,
        designId: design.id,
        orgId: user.orgId,
        viewportImageDataUrl: body.viewportImageDataUrl,
        payload,
      });
    });

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'render.ai_viewport',
      subjectType: 'RenderJob',
      subjectId: job.id,
      meta: { cost, intent },
    });
    logOpsEvent('render', 'ai_viewport', {
      orgId: user.orgId,
      designId: design.id,
      jobId: job.id,
      cost,
    });
    res.status(202).json(job);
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
      select: { id: true, currentVersionId: true },
    });
    if (!design) throw NotFound('Design not found');
    const versionId = body.designRevision === undefined ? design.currentVersionId :
      (await prisma.designVersion.findUnique({
        where: { designId_revision: { designId: design.id, revision: body.designRevision } },
        select: { id: true },
      }))?.id;
    if (!versionId) throw Conflict('The saved design revision for this render is unavailable');

    const engine: RenderEngine = body.engine ?? 'eevee';
    const panoResolution =
      body.kind === 'panorama_360' ? (body.panoResolution ?? '4k') : undefined;
    const cost = computeRenderCreditCost({
      kind: body.kind,
      engine,
      ...(panoResolution ? { panoResolution } : {}),
    });
    const fromPurchased = await purchasedDebitOrThrow(user.orgId, user.id, cost);
    await reapStaleRenderJobs(user.orgId);
    await assertOrgRenderCapacity(user.orgId);

    const payload = RenderPayloadSchema.parse({
      kind: body.kind,
      engine,
      lighting: body.lighting,
      panoResolution,
      useProjectMaterials: body.useProjectMaterials ?? true,
      stylePrompt: body.stylePrompt,
      referenceImageDataUrl: body.referenceImageDataUrl,
      roomId: body.roomId,
      camera: body.camera,
      designVersionId: versionId,
      purchasedDebit: fromPurchased,
    });

    const job = await prisma.$transaction(async (tx) => {
      if (fromPurchased > 0) {
        await tx.renderCredits.update({
          where: { orgId: user.orgId },
          data: { balance: { decrement: fromPurchased } },
        });
      }
      return tx.renderJob.create({
        data: {
          orgId: user.orgId,
          designId: design.id,
          kind: body.kind,
          status: 'queued',
          creditCost: cost,
          payload: payload as object,
          createdByUserId: user.id,
        },
      });
    });

    await enqueueRender({
      jobId: job.id,
      kind: body.kind,
      designId: design.id,
      designVersionId: payload.designVersionId,
      engine,
      lighting: body.lighting,
      panoResolution,
      roomId: body.roomId,
      camera: body.camera,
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
    if (!retryChargesAgain(old.status)) throw BadRequest('Only failed jobs can be retried');

    const raw = old.payload;
    const parsed = RenderPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      throw BadRequest('This job has no stored render settings; enqueue a new render instead.');
    }
    const p = parsed.data;
    if (!p.designVersionId) {
      throw BadRequest('This job has no frozen design revision; enqueue a new render instead.');
    }
    const engine: RenderEngine = p.engine ?? 'eevee';
    const panoResolution =
      p.kind === 'panorama_360' ? (p.panoResolution ?? '4k') : undefined;
    const cost = computeRenderCreditCost({
      kind: p.kind,
      engine,
      ...(panoResolution ? { panoResolution } : {}),
    });
    await reapStaleRenderJobs(user.orgId);
    await assertOrgRenderCapacity(user.orgId);

    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(112209, hashtext(${retryReplacementKey(old.id)}))`;
      const prior = await tx.renderJob.findFirst({
        where: {
          orgId: user.orgId,
          designId: old.designId,
          status: { in: ['queued', 'running', 'done'] },
          payload: { path: ['retryOf'], equals: old.id },
        },
      });
      const priorRetryOf =
        prior?.payload && typeof prior.payload === 'object' && !Array.isArray(prior.payload)
          ? (prior.payload as { retryOf?: string }).retryOf
          : undefined;
      if (prior && retryAlreadyReplaced({ status: prior.status, retryOf: priorRetryOf }, old.id)) {
        return { job: prior, created: false as const };
      }
      const fromPurchased = await purchasedDebitOrThrow(user.orgId, user.id, cost);
      const payload = RenderPayloadSchema.parse({
        ...p,
        engine,
        panoResolution,
        purchasedDebit: fromPurchased,
        designVersionId: p.designVersionId,
        retryOf: old.id,
      });
      if (fromPurchased > 0) {
        await tx.renderCredits.update({
          where: { orgId: user.orgId },
          data: { balance: { decrement: fromPurchased } },
        });
      }
      const job = await tx.renderJob.create({
        data: {
          orgId: user.orgId,
          designId: old.designId,
          kind: p.kind,
          status: 'queued',
          creditCost: cost,
          payload: payload as object,
          createdByUserId: user.id,
        },
      });
      return { job, created: true as const };
    });

    if (!outcome.created) {
      res.status(200).json(outcome.job);
      return;
    }
    const job = outcome.job;

    await enqueueRender({
      jobId: job.id,
      kind: p.kind,
      designId: old.designId,
      designVersionId: p.designVersionId,
      engine,
      lighting: p.lighting,
      panoResolution,
      roomId: p.roomId,
      camera: p.camera,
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

const RefineBody = z.object({
  maskBase64: z.string().max(4_000_000).optional(),
  prompt: z.string().max(500).optional(),
});

/** In-paint / region refine on a completed still render (stores pending preview in payload). */
router.post(
  '/:id/refine',
  validateParams(IdParam),
  validateBody(RefineBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const job = await prisma.renderJob.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!job) throw NotFound('Render job not found');
    if (job.status !== 'done' || !job.outputUrl) {
      throw BadRequest('Refine requires a completed render with output');
    }
    if (job.kind !== 'still_hd' && job.kind !== 'still_fhd' && job.kind !== 'still_4k') {
      throw BadRequest('Region refine is supported for still renders only');
    }
    const fsPath = uploadsPathFromUrl(job.outputUrl);
    if (!fsPath) throw BadRequest('Output file not found on disk');

    const body = RefineBody.parse(req.body);
    const result = await refineRenderedImage({
      inputPath: fsPath,
      jobId: job.id,
      orgId: user.orgId,
      maskBase64: body.maskBase64,
      prompt: body.prompt,
    });

    const prior = (job.payload && typeof job.payload === 'object' ? job.payload : {}) as Record<
      string,
      unknown
    >;
    const pendingUrl =
      result.refined && result.outputPath !== fsPath
        ? publicUrlFromAbsolute(result.outputPath)
        : job.outputUrl;

    const nextPayload = {
      ...prior,
      aiRefine: {
        pending: {
          outputUrl: pendingUrl,
          sourceOutputUrl: job.outputUrl,
          refined: result.refined,
          note: result.note,
          prompt: body.prompt?.trim() || undefined,
        },
      },
    };

    const updated = await prisma.renderJob.update({
      where: { id: job.id },
      data: { payload: nextPayload as object },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'render.refine',
      subjectType: 'RenderJob',
      subjectId: job.id,
      meta: { refined: result.refined, note: result.note },
    });
    res.json(updated);
  })
);

const RefineAcceptBody = z.object({ accept: z.boolean() });

/** Accept or reject a pending refine preview. */
router.post(
  '/:id/refine/accept',
  validateParams(IdParam),
  validateBody(RefineAcceptBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const job = await prisma.renderJob.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!job) throw NotFound('Render job not found');
    const prior = (job.payload && typeof job.payload === 'object' ? job.payload : {}) as Record<
      string,
      unknown
    >;
    const aiRefine = prior.aiRefine as
      | { pending?: { outputUrl?: string; sourceOutputUrl?: string; refined?: boolean; note?: string } }
      | undefined;
    const pending = aiRefine?.pending;
    if (!pending?.outputUrl) throw BadRequest('No pending refine to accept or reject');

    const { accept } = RefineAcceptBody.parse(req.body);
    let outputUrl = job.outputUrl;
    let nextPayload: Record<string, unknown>;

    if (accept && pending.refined && pending.outputUrl !== job.outputUrl) {
      outputUrl = pending.outputUrl;
      nextPayload = {
        ...prior,
        aiRefine: {
          accepted: true,
          sourceOutputUrl: pending.sourceOutputUrl ?? job.outputUrl,
          note: pending.note,
        },
        aiEnhance: {
          ...(typeof prior.aiEnhance === 'object' && prior.aiEnhance ? prior.aiEnhance : {}),
          enhanced: true,
          note: pending.note ?? 'refine',
          originalOutputUrl: pending.sourceOutputUrl ?? job.outputUrl,
        },
      };
    } else {
      nextPayload = {
        ...prior,
        aiRefine: { rejected: true, note: pending.note },
      };
    }

    const updated = await prisma.renderJob.update({
      where: { id: job.id },
      data: { outputUrl, payload: nextPayload as object },
    });
    res.json(updated);
  })
);

export default router;
