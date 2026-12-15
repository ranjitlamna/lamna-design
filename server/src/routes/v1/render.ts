import { Router, raw } from 'express';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PNG } from 'pngjs';
import { buildLocalRenderPackage } from '../../services/local-render-package.js';
import { z } from 'zod';
import { DaylightBalanceLevelsSchema, RenderLightingSchema, RenderNearClipSchema, RenderStillFocusSchema, CameraBookmarkSchema, ProjectLaminateSchema, ProjectSettingsSchema,
  type DaylightBalanceLevels, type RoomRenderSetup } from '@lamna/types';
import { savedViewToBlenderCamera, stockSurface } from '@lamna/parametric';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { BadRequest, Conflict, NotFound, Unauthorized, UnprocessableEntity } from '../../errors.js';
import { enqueueRender, assertOrgRenderCapacity, reapStaleRenderJobs } from '../../services/render-queue.service.js';
import { ConnectedFloorFinishesSchema, FloorLaminateAppearanceSchema, PinnedCataloguePhotoError, snapshotRenderSwatches,
  verifyPinnedCataloguePhotos } from '../../services/render-catalogue-swatches.js';
import { CataloguePhotoSpanSnapshotSchema, legacyCataloguePhotoSpans,
  snapshotCataloguePhotoSpans } from '../../services/catalogue-photo-span.js';
import { listMaterialsForProject } from '../../services/lamnaplus-cutlist.service.js';
import { parsePlusProjectId, resolveEffectiveLpProjectId } from '../../lib/lp-project-id.js';
import { CabinetMapSnapshotSchema, CabinetMaterialBindingError, LaminateMapSnapshotSchema, WorktopMapSnapshotSchema,
  LaminateMapCoverageSchema, LaminateMapRecoveredIdsSchema, snapshotCabinetMaps, snapshotLaminateMaps, snapshotWorktopMaps } from '../../services/render-cabinet-maps.js';
import { lightingForProofFinal } from '../../services/render-lighting-proof.js';
import { resolveRenderSun } from '../../services/render-sun-source.js';
import { loadPinnedDesignState } from '../../services/pinned-design-version.js';
import { projectStateToScene, selectRenderRoom } from '../../services/blender-renderer.js';
import { getRenderWorkerHealth } from '../../services/render-worker-health.service.js';
import { readShotBlendReceipt, shotBlendPath, ShotBlendReceiptSchema } from '../../services/render-shot-blend.js';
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
const StillFormatSchema = z.enum(['landscape', 'portrait', 'square']).optional();
const StillFocusSchema = RenderStillFocusSchema.optional();

const LightingSchema = RenderLightingSchema.optional();

const CreateSchema = z.object({
  designId: z.string().min(1).max(128),
  designRevision: z.number().int().positive().optional(),
  destination: z.enum(['server', 'local']).optional(),
  sourceStillId: z.string().min(1).max(128).optional(),
  useSourceRevision: z.boolean().optional(),
  finalizeLightingProof: z.boolean().optional(),
  keepBlend: z.boolean().optional(),
  keepSceneLinear: z.boolean().optional(),
  recoverMissingSwatches: z.boolean().optional(),
  recoverSwatchId: z.number().int().positive().optional(),
  kind: z.enum(['still_hd', 'still_fhd', 'still_4k', 'panorama_360']),
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']).optional(),
  sunSource: z.enum(['project', 'custom', 'diffuse']).optional(),
  lighting: LightingSchema,
  /** 360° equirectangular width tier; larger panos cost more credits. */
  panoResolution: z.enum(['4k', '6k', '8k']).optional(),
  stillFormat: StillFormatSchema,
  stillFocus: StillFocusSchema,
  nearClipM: RenderNearClipSchema.optional(),
  /** T11.3 — inject cutlist/material slugs into AI enhance prompt (default on). */
  useProjectMaterials: z.boolean().optional(),
  /** Optional style direction for AI enhance (SketchUp-style prompt). */
  stylePrompt: z.string().max(500).optional(),
  /** Reference mood-board image as data URL (JPEG/PNG, max ~400 KB). */
  referenceImageDataUrl: z.string().max(500_000).optional(),
  roomId: z.string().min(1).max(128).optional(),
  cameraBookmark: z.object({
    id: z.string().min(1).max(128),
    keepVerticals: z.boolean().optional(),
  }).optional(),
  /** Viewport pose from Preview3D (metres, Blender Z-up after client convert). */
  camera: z
    .object({
      pos: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(10).max(120),
      keepVerticals: z.boolean().optional(),
      nearClipM: RenderNearClipSchema.optional(),
    })
    .optional(),
});

/** Persisted on `RenderJob.payload` for retry. */
const RenderPayloadSchema = z.object({
  roomId: z.string().min(1).max(128).optional(),
  cameraBookmarkName: z.string().min(1).max(200).optional(),
  kind: z.enum(['still_hd', 'still_fhd', 'still_4k', 'panorama_360']),
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']).default('eevee'),
  lighting: LightingSchema.optional(),
  panoResolution: z.enum(['4k', '6k', '8k']).optional(),
  stillFormat: StillFormatSchema,
  stillFocus: StillFocusSchema,
  useProjectMaterials: z.boolean().optional(),
  stylePrompt: z.string().max(500).optional(),
  referenceImageDataUrl: z.string().max(500_000).optional(),
  camera: z
    .object({
      pos: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(10).max(120),
      keepVerticals: z.boolean().optional(),
      nearClipM: RenderNearClipSchema.optional(),
    })
    .optional(),
  /** DesignVersion frozen at enqueue so a later save cannot change the render. */
  catalogueSwatches: z.record(z.string()).optional(),
  cataloguePhotoSpans: CataloguePhotoSpanSnapshotSchema.optional(),
  floorLaminateMasterId: z.number().int().positive().optional(),
  floorLaminateAppearance: FloorLaminateAppearanceSchema.optional(),
  doorPresentationVersion: z.literal(1).optional(),
  cabinetPullBrushVersion: z.literal(1).optional(),
  skirtingFinishVersion: z.literal(1).optional(),
  ceilingGridVersion: z.union([z.literal(1), z.literal(2)]).optional(),
  frostedSkyVersion: z.literal(1).optional(),
  connectedPassageVersion: z.union([z.literal(1), z.literal(2)]).optional(),
  connectedFloorFinishes: ConnectedFloorFinishesSchema.optional(),
  cabinetMapSnapshot: CabinetMapSnapshotSchema.optional(),
  keepBlend: z.boolean().optional(),
  keepSceneLinear: z.boolean().optional(),
  cabinetMapIdentityVersion: z.union([z.literal(1), z.literal(2)]).optional(),
  laminateMapSnapshot: LaminateMapSnapshotSchema.optional(),
  laminateMapCoverage: LaminateMapCoverageSchema.optional(),
  laminateMapRecoveredIds: LaminateMapRecoveredIdsSchema.optional(),
  worktopMapSnapshot: WorktopMapSnapshotSchema.optional(),
  cabinetMapsRefreshed: z.literal(true).optional(),
  unavailableSwatches: z.array(z.object({ id: z.number(), name: z.string().optional() })).optional(),
  edgeBandFinishes: z.record(ProjectLaminateSchema).optional(),
  designVersionId: z.string().min(1).max(128).optional(),
  designRevision: z.number().int().positive().optional(),
  destination: z.enum(['server', 'local']).optional(),
  sourceStillId: z.string().min(1).max(128).optional(),
  previewFallback: z.boolean().optional(),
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

router.get('/local-capability', asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  res.set('Cache-Control', 'no-store').json({ localStills: true });
}));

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
    const local = body.destination === 'local';
    const native = local || !!env.BLENDER_PATH;
    if (local && (body.kind === 'panorama_360' || body.keepBlend || body.keepSceneLinear)) {
      throw BadRequest('Local rendering supports HD, FHD, and 4K PNG stills. Select Render server for panoramas or Blender and EXR files.');
    }
    if (body.lighting?.autoCutawayDaylight && (body.kind !== 'still_hd' ||
        (body.engine !== 'cycles-cpu' && body.engine !== 'cycles-gpu') || !native ||
        !body.lighting.cyclesDetail || body.lighting.cyclesProof || body.sourceStillId ||
        (body.nearClipM ?? body.camera?.nearClipM ?? .05) <= .05)) {
      throw BadRequest('Automatic cutaway daylight requires a new native Client presentation still with foreground clipping.');
    }
    const design = await prisma.design.findFirst({
      where: { id: body.designId, orgId: user.orgId },
      select: { id: true, projectId: true, lamnaPlusProjectId: true, currentVersionId: true, currentVersion: { select: { revision: true } },
        project: { select: { designSettings: true, lamnaPlusProjectId: true } } },
    });
    if (!design) throw NotFound('Design not found');
    let sourceSettings: z.infer<typeof RenderPayloadSchema> | undefined;
    let proofMeter: { exposure?: number; watts?: number; daylightBalance?: DaylightBalanceLevels;
      whiteBalance?: { kelvin: number; tint: number } } | undefined;
    if (body.sourceStillId) {
      const source = await prisma.renderJob.findFirst({
        where: { id: body.sourceStillId, orgId: user.orgId, designId: design.id, status: 'done' },
        select: { kind: true, payload: true, outputUrl: true },
      });
      const parsed = RenderPayloadSchema.safeParse(source?.payload);
      if (!source?.outputUrl || source.kind !== body.kind || body.kind === 'panorama_360'
        || !parsed.success || parsed.data.kind !== body.kind || parsed.data.previewFallback
        || !parsed.data.roomId || !parsed.data.camera) {
        throw Conflict('The original still is unavailable or has no saved room and camera.');
      }
      sourceSettings = parsed.data;
      if (body.finalizeLightingProof) {
        const meter = z.object({ meteredExposure: z.number().min(-8).max(8).optional(),
          softboxMeter: z.object({ watts: z.number().finite() }).optional(),
          resolvedDaylightBalance: DaylightBalanceLevelsSchema.optional(),
          resolvedWhiteBalance: z.object({ kelvin: z.number().int().min(2500).max(10000),
            tint: z.number().int().min(-50).max(50) }).optional() }).safeParse(source.payload);
        if (meter.success) proofMeter = { exposure: meter.data.meteredExposure, watts: meter.data.softboxMeter?.watts,
          daylightBalance: meter.data.resolvedDaylightBalance, whiteBalance: meter.data.resolvedWhiteBalance };
      }
    }
    if (body.useSourceRevision && (!sourceSettings?.designVersionId || body.designRevision !== undefined)) {
      throw BadRequest('Choose a finished still with a saved revision to render the original shot.');
    }
    if (body.recoverSwatchId !== undefined && !body.recoverMissingSwatches) throw BadRequest('Select a finish on an original still.');
    if (body.finalizeLightingProof && (!body.useSourceRevision || !sourceSettings?.lighting?.cyclesProof ||
        sourceSettings.lighting.cyclesDetail || sourceSettings.engine === 'eevee' ||
        body.recoverMissingSwatches || (body.engine && body.engine !== sourceSettings.engine))) {
      throw BadRequest('Choose a finished Cycles Lighting Proof and use its original engine and revision.');
    }
    if (body.recoverMissingSwatches && (!body.useSourceRevision || !sourceSettings?.unavailableSwatches?.length ||
        sourceSettings.useProjectMaterials === false || (body.engine && body.engine !== sourceSettings.engine))) {
      throw BadRequest('Recover finishes from the original still with its original engine.');
    }
    if (body.useSourceRevision && !native) throw BadRequest('Rendering the original shot requires Blender.');
    const versionId = body.useSourceRevision ? sourceSettings?.designVersionId :
      body.designRevision === undefined ? design.currentVersionId :
        (await prisma.designVersion.findUnique({
          where: { designId_revision: { designId: design.id, revision: body.designRevision } },
          select: { id: true },
        }))?.id;
    if (!versionId) throw Conflict('The saved design revision for this render is unavailable');
    const settings = sourceSettings ?? body;
    if (body.kind === 'panorama_360' && settings.stillFocus) {
      throw BadRequest('Camera focus is available for still renders');
    }
    const stillFormat = body.kind === 'panorama_360' ? undefined : settings.stillFormat;
    if (stillFormat && stillFormat !== 'landscape' && !native) {
      throw BadRequest('Portrait and square stills require the native render worker.');
    }
    const state = await loadPinnedDesignState(design.id, versionId);
    let roomId = settings.roomId;
    let camera = settings.camera;
    let cameraBookmarkName = sourceSettings?.cameraBookmarkName;
    const needsSavedSun = !sourceSettings && body.sunSource === undefined && body.lighting?.sun === undefined;
    const designState = state && (sourceSettings || body.cameraBookmark || needsSavedSun) && JSON.parse(state) as {
      cameraBookmarks?: Array<{ id: string }>;
      rooms?: Array<{ id: string; renderSetup?: Pick<RoomRenderSetup, 'sunSource'> }>;
    };
    if (sourceSettings && (!designState || !designState.rooms?.some(room => room.id === roomId))) {
      throw Conflict('The original room is unavailable in this design revision.');
    }
    if (!sourceSettings && body.cameraBookmark) {
      if (body.kind === 'panorama_360') throw BadRequest('Saved views are available for still renders');
      const bookmark = CameraBookmarkSchema.safeParse(
        designState ? designState.cameraBookmarks?.find(view => view.id === body.cameraBookmark?.id) : undefined,
      );
      if (!bookmark.success) throw Conflict('The saved view is unavailable on this design revision');
      roomId ??= bookmark.data.roomId ?? (designState ? designState.rooms?.[0]?.id : undefined);
      if (!roomId || !designState || !designState.rooms?.some(room => room.id === roomId) ||
          (bookmark.data.roomId && bookmark.data.roomId !== roomId)) {
        throw Conflict('The saved view belongs to a different room');
      }
      camera = { ...savedViewToBlenderCamera(bookmark.data), keepVerticals: body.cameraBookmark.keepVerticals };
      cameraBookmarkName = bookmark.data.name;
    }

    const savedRoom = designState
      ? roomId ? designState.rooms?.find(room => room.id === roomId) : designState.rooms?.[0]
      : undefined;
    const lighting = sourceSettings ? sourceSettings.lighting
      : resolveRenderSun(body.lighting, body.sunSource, savedRoom?.renderSetup?.sunSource);

    const nearClipM = sourceSettings ? camera?.nearClipM : body.nearClipM ?? camera?.nearClipM;
    if (nearClipM !== undefined) {
      if (body.kind === 'panorama_360' || !native || !camera) {
        throw BadRequest('Foreground clipping requires a camera and a native still render.');
      }
      camera = { ...camera, nearClipM };
    }

    const engine: RenderEngine = (body.useSourceRevision ? body.engine : undefined) ?? settings.engine ?? 'eevee';
    if (body.keepSceneLinear && !body.keepBlend) {
      throw BadRequest('Enable Keep Blender file to keep a raw EXR from the same shot.');
    }
    if (body.keepBlend && ((body.sourceStillId && !body.finalizeLightingProof) || body.kind === 'panorama_360' || !native ||
      engine === 'eevee' || !(settings.lighting?.cyclesProof || settings.lighting?.cyclesDetail))) {
      throw BadRequest('Keep a Blender file on a new native Lighting Proof or High Detail still, or when promoting a finished Lighting Proof.');
    }
    if (engine === 'eevee' && sourceSettings?.connectedPassageVersion !== undefined) {
      throw Conflict('This saved render includes a connected passage. Use Cycles to replay it.');
    }
    let catalogueSwatches = body.useSourceRevision ? sourceSettings?.catalogueSwatches : undefined;
    let cataloguePhotoSpans = body.useSourceRevision ? sourceSettings?.cataloguePhotoSpans : undefined;
    if (catalogueSwatches) {
      try {
        await verifyPinnedCataloguePhotos(catalogueSwatches);
      } catch (error) {
        if (error instanceof PinnedCataloguePhotoError) throw Conflict(error.message);
        throw error;
      }
    }
    const panoResolution =
      body.kind === 'panorama_360' ? (body.panoResolution ?? '4k') : undefined;
    const cost = local ? 0 : computeRenderCreditCost({
      kind: body.kind,
      engine,
      ...(panoResolution ? { panoResolution } : {}),
    });
    const fromPurchased = await purchasedDebitOrThrow(user.orgId, user.id, cost);
    await reapStaleRenderJobs(user.orgId);
    await assertOrgRenderCapacity(user.orgId);

    let floorLaminateMasterId = body.useSourceRevision ? sourceSettings?.floorLaminateMasterId : undefined;
    let floorLaminateAppearance = body.useSourceRevision ? sourceSettings?.floorLaminateAppearance : undefined;
    let cabinetMapSnapshot = body.useSourceRevision ? sourceSettings?.cabinetMapSnapshot : undefined;
    let laminateMapSnapshot = body.useSourceRevision ? sourceSettings?.laminateMapSnapshot : undefined;
    let laminateMapRecoveredIds = body.useSourceRevision ? sourceSettings?.laminateMapRecoveredIds : undefined;
    let cabinetMapIdentityVersion = body.useSourceRevision ? sourceSettings?.cabinetMapIdentityVersion : undefined;
    let unavailableSwatches = body.useSourceRevision ? sourceSettings?.unavailableSwatches : undefined;
    let edgeBandFinishes = body.useSourceRevision ? sourceSettings?.edgeBandFinishes : undefined;
    if (body.recoverMissingSwatches && unavailableSwatches) {
      const missing = unavailableSwatches.filter(({ id }) => !catalogueSwatches?.[id] &&
        (body.recoverSwatchId === undefined || id === body.recoverSwatchId));
      if (!missing.length) throw Conflict('The selected finish is not missing from this still.');
      if (!user.token) throw Unauthorized();
      const recovered = await snapshotRenderSwatches(user.token, missing.map(({ id }) => id));
      const pending = missing.filter(({ id }) => !recovered[id]);
      if (pending.length) {
        const labels = pending.map(({ id, name }) => name ? `${name} (#${id})` : `#${id}`);
        throw Conflict(`Catalogue photos still unavailable: ${labels.join(', ')}. No render queued or credits charged.`);
      }
      // Only fill gaps in this shot. Never refresh an already-approved photograph.
      const existingPhotos = new Set(Object.values(catalogueSwatches ?? {}));
      cataloguePhotoSpans = {
        ...await snapshotCataloguePhotoSpans(user.orgId,
          Object.fromEntries(Object.entries(recovered).filter(([, photo]) => !existingPhotos.has(photo)))),
        ...(cataloguePhotoSpans ?? legacyCataloguePhotoSpans(catalogueSwatches)),
      };
      catalogueSwatches = { ...recovered, ...catalogueSwatches };
      // Preserve existing map pins and bind recovered maps to the recovered photo bytes.
      const newIds = missing.map(({ id }) => id).filter(id => !Object.hasOwn(laminateMapSnapshot ?? {}, id));
      const maps = await snapshotLaminateMaps(user.orgId, [], recovered, newIds);
      const mapIds = Object.keys(maps).map(Number);
      if (mapIds.length) {
        laminateMapSnapshot = { ...laminateMapSnapshot, ...maps };
        if (sourceSettings?.laminateMapCoverage !== 'assigned-surfaces-v2') {
          laminateMapRecoveredIds = [...new Set([...(laminateMapRecoveredIds ?? []), ...mapIds])];
        }
      }
      const remaining = unavailableSwatches.filter(({ id }) => !catalogueSwatches?.[id]);
      unavailableSwatches = remaining.length ? remaining : undefined;
    }
    const captureCatalogue = !body.useSourceRevision && user.token && settings.useProjectMaterials !== false;
    const captureCabinet = native && cabinetMapSnapshot === undefined;
    const useModuleMaterialIds = !body.useSourceRevision || cabinetMapIdentityVersion === 2;
    // Replay a proof using the same cabinet geometry it was approved with.
    const doorPresentationVersion = body.useSourceRevision ? sourceSettings?.doorPresentationVersion : 1;
    const cabinetPullBrushVersion = body.useSourceRevision ? sourceSettings?.cabinetPullBrushVersion : 1;
    const skirtingFinishVersion = body.useSourceRevision ? sourceSettings?.skirtingFinishVersion : 1;
    const ceilingGridVersion = body.useSourceRevision ? sourceSettings?.ceilingGridVersion : 2;
    let connectedPassageVersion = body.useSourceRevision ? sourceSettings?.connectedPassageVersion : undefined;
    let connectedFloorFinishes = body.useSourceRevision ? sourceSettings?.connectedFloorFinishes : undefined;
    const checkCyclesRequirements = !native || (engine === 'eevee' && body.kind !== 'panorama_360');
    const materialScene = state && (captureCatalogue || captureCabinet || checkCyclesRequirements) ? projectStateToScene(state, undefined,
      settings.lighting?.interiorProfile === 'photographic-v1', doorPresentationVersion === 1,
      skirtingFinishVersion !== 1, ceilingGridVersion ?? 0, useModuleMaterialIds) : { rooms: [] };
    if (materialScene.rooms.some(r => !roomId || r.id === roomId)) {
      if (engine !== 'eevee' && body.kind !== 'panorama_360') {
        selectRenderRoom(materialScene, roomId, body.useSourceRevision ? connectedPassageVersion : 2);
      } else selectRenderRoom(materialScene, roomId);
      if (!body.useSourceRevision && materialScene.rooms.length > 1) connectedPassageVersion = 2;
    } else materialScene.rooms = [];
    if (checkCyclesRequirements && materialScene.rooms.some(candidate =>
      candidate.trim?.some(part => part.glazing === 'rated-clear-t70-v1'))) {
      throw Conflict('Rated clear glazing requires the native Cycles renderer.');
    }
    if (checkCyclesRequirements && materialScene.rooms.some(candidate =>
      candidate.lights.some(light => light.on !== false && light.profileOptic === 'focused-60'))) {
      throw Conflict('Focused linear profile optics require the native Cycles renderer.');
    }
    const [room, ...connectedRooms] = materialScene.rooms;
    const modules = materialScene.rooms.flatMap(candidate => candidate.modules);
    const walls = materialScene.rooms.flatMap(candidate => candidate.walls);
    const worktops = materialScene.rooms.flatMap(candidate => candidate.worktops ?? []);
    if (captureCabinet) {
      cabinetMapIdentityVersion = useModuleMaterialIds ? 2 : 1;
      try {
        cabinetMapSnapshot = await snapshotCabinetMaps(user.orgId, modules, cabinetMapIdentityVersion);
      } catch (error) {
        if (error instanceof CabinetMaterialBindingError) throw Conflict(error.message);
        throw error;
      }
    }
    if (captureCatalogue && user.token) {
      const finishes = new Map<number, string | undefined>();
      const floorStockId = room?.floorFinish?.materialId.match(/^lp-([1-9]\d*)$/)?.[1];
      const connectedStockIds = connectedRooms.flatMap(candidate => {
        const stock = candidate.floorFinish?.materialId.match(/^lp-([1-9]\d*)$/)?.[1];
        return stock && candidate.id ? [{ roomId: candidate.id, stockId: Number(stock) }] : [];
      });
      if (floorStockId || connectedStockIds.length) {
        const projectId = resolveEffectiveLpProjectId({
          designLpProjectId: design.lamnaPlusProjectId, projectLpProjectId: design.project?.lamnaPlusProjectId,
          designProjectId: design.projectId,
        });
        if (projectId != null) {
          const materials = await listMaterialsForProject(user.token, projectId).catch(() => {
            throw Conflict('LamnaPlus floor materials are unavailable. No render queued.');
          });
          const selected = materials.find(material => material.id === Number(floorStockId));
          floorLaminateMasterId = selected?.laminateMasterId;
          if (floorLaminateMasterId && selected) {
            const finishName = selected.finishName || selected.name;
            finishes.set(floorLaminateMasterId, finishName);
            floorLaminateAppearance = stockSurface(finishName, undefined, floorLaminateMasterId);
          }
          const hallFinishes = connectedStockIds.flatMap(({ roomId: connectedId, stockId }) => {
            const matched = materials.find(material => material.id === stockId);
            if (!matched?.laminateMasterId) return [];
            const finishName = matched.finishName || matched.name;
            finishes.set(matched.laminateMasterId, finishName);
            return [[connectedId, {
              id: matched.laminateMasterId,
              appearance: stockSurface(finishName, undefined, matched.laminateMasterId),
            }] as const];
          });
          if (hallFinishes.length) connectedFloorFinishes = Object.fromEntries(hallFinishes);
        }
      }
      for (const part of modules) {
        if (part.laminateMasterId !== undefined) finishes.set(part.laminateMasterId, part.materialName ?? finishes.get(part.laminateMasterId));
        if (part.innerFace?.id !== undefined) finishes.set(part.innerFace.id, part.innerFace.name);
      }
      for (const wall of walls) for (const finish of wall.finishes ?? []) {
        if (finish.laminate) finishes.set(finish.laminate.id, finish.laminate.name);
      }
      const codes = new Set(modules.flatMap(part => part.edgeBand?.code ? [part.edgeBand.code] : []));
      if (codes.size) {
        const directId = design.projectId ? null : parsePlusProjectId(design.lamnaPlusProjectId);
        const project = design.project ?? (directId == null ? null : await prisma.project.findFirst({
          where: { id: String(directId), orgId: user.orgId }, select: { designSettings: true },
        }));
        const projectSettings = ProjectSettingsSchema.safeParse(project?.designSettings);
        if (projectSettings.success) {
          const bands = projectSettings.data.bands.filter(band => codes.has(band.code));
          if (bands.length) edgeBandFinishes = Object.fromEntries(bands.map(band => [band.code, band.laminate]));
          for (const { laminate } of bands) finishes.set(laminate.id, laminate.name);
        }
      }
      if (finishes.size) {
        const files = await snapshotRenderSwatches(user.token, [...finishes.keys()]);
        catalogueSwatches = files;
        cataloguePhotoSpans = await snapshotCataloguePhotoSpans(user.orgId, files);
        const missing = [...finishes].filter(([id]) => !files[id]).map(([id, name]) => ({ id, name }));
        if (missing.length) unavailableSwatches = missing;
      }
    }
    const additionalLaminateIds = walls.flatMap(wall =>
      wall.finishes?.flatMap(face => face.laminate ? [face.laminate.id] : []) ?? []);
    if (floorLaminateMasterId) additionalLaminateIds.push(floorLaminateMasterId);
    additionalLaminateIds.push(...Object.values(connectedFloorFinishes ?? {}).map(floor => floor.id));
    if (!body.useSourceRevision && native && catalogueSwatches) {
      laminateMapSnapshot = await snapshotLaminateMaps(user.orgId, modules, catalogueSwatches, additionalLaminateIds);
    }
    const worktopMaps = body.useSourceRevision ? sourceSettings?.worktopMapSnapshot
      : native && settings.useProjectMaterials !== false && worktops.length
        ? await snapshotWorktopMaps(user.orgId, worktops) : undefined;
    const payload = RenderPayloadSchema.parse({
      kind: body.kind,
      destination: body.destination,
      keepBlend: body.keepBlend || undefined,
      keepSceneLinear: body.keepSceneLinear || undefined,
      catalogueSwatches,
      cataloguePhotoSpans,
      floorLaminateMasterId,
      floorLaminateAppearance,
      doorPresentationVersion,
      cabinetPullBrushVersion,
      skirtingFinishVersion,
      ceilingGridVersion,
      frostedSkyVersion: body.useSourceRevision ? sourceSettings?.frostedSkyVersion : 1,
      connectedPassageVersion,
      connectedFloorFinishes,
      cabinetMapSnapshot,
      cabinetMapIdentityVersion,
      laminateMapSnapshot,
      laminateMapRecoveredIds,
      // Keep older approvals on their original map coverage.
      laminateMapCoverage: body.useSourceRevision ? sourceSettings?.laminateMapCoverage
        : laminateMapSnapshot && 'assigned-surfaces-v2',
      worktopMapSnapshot: worktopMaps && Object.keys(worktopMaps).length ? worktopMaps : undefined,
      cabinetMapsRefreshed: body.useSourceRevision && captureCabinet ? true : undefined,
      unavailableSwatches,
      edgeBandFinishes,
      engine,
      lighting: body.finalizeLightingProof && sourceSettings?.lighting
        ? lightingForProofFinal(sourceSettings.lighting, proofMeter?.exposure, proofMeter?.watts,
          proofMeter?.daylightBalance, proofMeter?.whiteBalance)
        : lighting,
      panoResolution,
      stillFormat,
      stillFocus: settings.stillFocus,
      useProjectMaterials: settings.useProjectMaterials ?? true,
      stylePrompt: settings.stylePrompt,
      referenceImageDataUrl: settings.referenceImageDataUrl,
      roomId,
      camera,
      cameraBookmarkName,
      designVersionId: versionId,
      designRevision: body.useSourceRevision ? sourceSettings?.designRevision : body.designRevision ?? design.currentVersion?.revision,
      sourceStillId: body.sourceStillId,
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
          status: local ? 'running' : 'queued',
          creditCost: cost,
          payload: payload as object,
          createdByUserId: user.id,
        },
      });
    });

    const renderParams = {
      jobId: job.id,
      kind: body.kind,
      designId: design.id,
      designVersionId: payload.designVersionId,
      engine,
      lighting: payload.lighting,
      panoResolution,
      roomId,
      camera,
    };
    if (local) {
      try {
        const localPackage = await buildLocalRenderPackage(renderParams);
        res.set('Cache-Control', 'no-store').status(202).json({ ...job, localPackage });
      } catch (error) {
        await prisma.renderJob.updateMany({
          where: { id: job.id, status: 'running' },
          data: { status: 'failed', error: 'Could not prepare the local render package. Check the saved scene assets or choose Render server.' },
        });
        throw error;
      }
      return;
    }
    await enqueueRender(renderParams);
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

function readLocalReceipt(value?: string) {
  if (!value || value.length > 512) return {};
  try {
    const rawReceipt = z.record(z.string()).parse(JSON.parse(value));
    const exposure = z.coerce.number().min(-8).max(8).safeParse(rawReceipt.exposure);
    const [mode, watts] = (rawReceipt.softbox ?? '').split(' ');
    const fill = z.object({ mode: z.enum(['metered', 'manual', 'fixed']), watts: z.coerce.number().positive().max(20000) }).safeParse({ mode, watts });
    const [kelvin, tint] = (rawReceipt.whiteBalance ?? '').split(' ');
    const white = z.object({ kelvin: z.coerce.number().int().min(2500).max(10000), tint: z.coerce.number().int().min(-50).max(50) })
      .safeParse({ kelvin, tint });
    const [hdriStrength, fixtureOutputPercent] = (rawReceipt.daylight ?? '').split(' ');
    const daylight = DaylightBalanceLevelsSchema.safeParse({ hdriStrength: Number(hdriStrength), fixtureOutputPercent: Number(fixtureOutputPercent) });
    return {
      ...(exposure.success && { meteredExposure: exposure.data }),
      ...(fill.success && { softboxMeter: fill.data }),
      ...(white.success && { resolvedWhiteBalance: white.data }),
      ...(daylight.success && { resolvedDaylightBalance: daylight.data }),
    };
  } catch {
    return {};
  }
}

async function requireLocalJob(id: string, orgId: string, userId: string) {
  const job = await prisma.renderJob.findFirst({ where: { id, orgId, createdByUserId: userId } });
  const payload = RenderPayloadSchema.safeParse(job?.payload);
  if (!job || !payload.success || payload.data.destination !== 'local') throw NotFound('Local render job not found');
  return { job, payload: payload.data };
}

router.post('/:id/local-output', validateParams(IdParam), raw({ type: 'image/png', limit: '48mb' }),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { job, payload } = await requireLocalJob(String(req.params.id), user.orgId, user.id);
    if (job.status === 'done') { res.json(job); return; }
    if (job.status !== 'running') throw Conflict('This local render job is no longer open.');
    const image = req.body;
    const size = payload.kind === 'still_hd' ? [1280, 720] : payload.kind === 'still_fhd' ? [1920, 1080] : [3840, 2160];
    const [width, height] = payload.stillFormat === 'portrait' ? [size[1], size[0]]
      : payload.stillFormat === 'square' ? [4 * size[1]! / 3, 4 * size[1]! / 3] : size;
    if (!Buffer.isBuffer(image) || image.length < 29 || image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height) {
      throw BadRequest('The image must be a PNG at the selected still resolution.');
    }
    try { PNG.sync.read(image); } catch { throw BadRequest('The rendered PNG is incomplete or invalid.'); }
    const receipt = readLocalReceipt(req.get('X-Lamna-Render-Receipt'));
    const name = `${job.id}-local-${randomUUID()}.png`;
    const folder = path.resolve(env.UPLOAD_DIR, 'renders');
    await fs.mkdir(folder, { recursive: true });
    const file = path.join(folder, name);
    await fs.writeFile(file, image);
    let updated;
    try {
      updated = await prisma.renderJob.update({
        where: { id: job.id, status: 'running' },
        data: { status: 'done', outputUrl: '/uploads/renders/' + name, payload: { ...payload, ...receipt, renderCompute: payload.engine } },
      });
    } catch (error) {
      await fs.rm(file, { force: true });
      const current = await prisma.renderJob.findUnique({ where: { id: job.id } });
      if (current?.status === 'done') { res.json(current); return; }
      throw error;
    }
    res.json(updated);
  }),
);

router.post('/:id/local-failed', validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { job } = await requireLocalJob(String(req.params.id), user.orgId, user.id);
    const { message } = z.object({ message: z.string().min(1).max(500) }).parse(req.body);
    await prisma.renderJob.updateMany({
      where: { id: job.id, status: 'running' },
      data: { status: 'failed', error: message },
    });
    res.status(204).end();
  }),
);

router.get(
  ['/:id/export.blend', '/:id/export.exr'],
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const job = await prisma.renderJob.findFirst({
      where: { id: req.params.id!, orgId: user.orgId },
      select: { status: true, payload: true },
    });
    if (!job) throw NotFound('Render job not found');
    const exr = req.path.toLowerCase().endsWith('.exr');
    const format = exr ? 'exr' : 'blend';
    const payload = z.object({ shotBlend: ShotBlendReceiptSchema.optional(), shotExr: ShotBlendReceiptSchema.optional() })
      .safeParse(job.payload);
    const expected = payload.success ? payload.data[exr ? 'shotExr' : 'shotBlend'] : undefined;
    if (job.status !== 'done' || !expected) {
      throw Conflict(exr ? 'This shot has no raw EXR. Enable Keep raw EXR on a new still.'
        : 'This shot has no saved Blender file. Enable Keep Blender file on a new still.');
    }
    const file = shotBlendPath(req.params.id!, format);
    const actual = await readShotBlendReceipt(file).catch(() => null);
    if (!actual || actual.sha256 !== expected.sha256 || actual.bytes !== expected.bytes) {
      throw Conflict('The saved shot file is missing or damaged. Start a new still to replace it.');
    }
    res.set('Cache-Control', 'private, no-store');
    res.download(file, `lamna-shot.${format}`, { dotfiles: 'allow' });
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
        destination: 'server',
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
