import { Router } from 'express';
import { z } from 'zod';
import {
  CreateDesignRequestSchema,
  PaginationSchema,
  PatchDesignPipelineStageSchema,
  UpdateDesignRequestSchema,
} from '@lamna/types';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import * as designs from '../../services/design.service.js';
import { PatchWorldBodySchema } from '../../services/design.service.js';
import { Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import { prisma } from '../../db.js';
import { sendDesignToProduction } from '../../services/design-production-handoff.service.js';
import { pushDesignCutlist } from '../../services/push-cutlist.service.js';
import { releaseDesignToFactory } from '../../services/release-to-factory.service.js';
import { raiseFactoryBlocker } from '../../services/factory-blocker.service.js';
import { scheduleWebhookDeliveries } from '../../services/webhook-delivery.service.js';
import { logOpsEvent } from '../../services/observability.service.js';
import {
  mintShareToken,
  revokeShareTokenRoute,
  ShareCreateBody,
  ShareRevokeBody,
} from './share.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });
const VersionParam = IdParam.extend({ versionId: z.string().min(1).max(128) });
const ListQuery = PaginationSchema.extend({ projectId: z.string().optional() });
const WipQuery = z.object({
  days: z.coerce.number().int().min(1).max(30).default(14),
});

router.get(
  '/',
  validateQuery(ListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ListQuery.parse(req.query);
    const result = await designs.listForOrg(user.orgId, {
      projectId: q.projectId,
      cursor: q.cursor,
      limit: q.limit,
    });
    res.json(result);
  })
);

router.get(
  '/me/wip',
  validateQuery(WipQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = WipQuery.parse(req.query);
    const result = await designs.listWipForUser(user.orgId, user.id, q.days);
    res.json(result);
  })
);

router.get(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    // Optimistic concurrency: clients send back If-Match on PUT
    res.setHeader('ETag', `W/"${detail.currentRevision}"`);
    res.json(detail);
  })
);

router.post(
  '/',
  validateBody(CreateDesignRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateDesignRequestSchema.parse(req.body);
    const detail = await designs.create(user.orgId, user.id, body, user.token);
    logOpsEvent('design', 'created', { designId: detail.id });
    res.status(201).setHeader('ETag', `W/"${detail.currentRevision}"`).json(detail);
  })
);

router.patch(
  '/:id/pipeline-stage',
  validateParams(IdParam),
  validateBody(PatchDesignPipelineStageSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchDesignPipelineStageSchema.parse(req.body);
    const detail = await designs.patchPipelineStage(
      user.orgId,
      user.id,
      req.params.id!,
      body.pipelineStage
    );
    res.setHeader('ETag', `W/"${detail.currentRevision}"`).json(detail);
  })
);

const DesignSalesChannelBody = z.object({
  salesChannelId: z.union([z.string().min(1).max(128), z.null()]),
});

/** BI-C3 — per-design sales channel (catalog + quote). */
router.patch(
  '/:id/sales-channel',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(DesignSalesChannelBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = DesignSalesChannelBody.parse(req.body);
    const detail = await designs.patchDesignSalesChannel(
      user.orgId,
      user.id,
      req.params.id!,
      body.salesChannelId
    );
    res.setHeader('ETag', `W/"${detail.currentRevision}"`).json(detail);
  })
);

router.put(
  '/:id',
  validateParams(IdParam),
  validateBody(UpdateDesignRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = UpdateDesignRequestSchema.parse(req.body);
    const ifMatch = req.header('if-match');
    const expectedRevision = parseIfMatch(ifMatch);
    const detail = await designs.update(user.orgId, user.id, req.params.id!, {
      ...body,
      expectedRevision,
    });
    void scheduleWebhookDeliveries(user.orgId, 'design.updated', {
      designId: req.params.id,
      revision: detail.currentRevision,
    });
    res.setHeader('ETag', `W/"${detail.currentRevision}"`).json(detail);
  })
);

const LightMarkRequest = z.object({ roomId: z.string().min(1).max(128), fixtureId: z.string().min(1).max(128) });

router.post(
  '/:id/light-marks',
  validateParams(IdParam), validateBody(LightMarkRequest),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { roomId, fixtureId } = LightMarkRequest.parse(req.body);
    res.json(await designs.reservePlacementMark(req.user.orgId, req.user.id, req.params.id!, roomId, fixtureId, 'light'));
  })
);

const ApplianceMarkRequest = z.object({ roomId: z.string().min(1).max(128), instanceId: z.string().min(1).max(128) });
router.post(
  '/:id/appliance-marks',
  validateParams(IdParam), validateBody(ApplianceMarkRequest),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { roomId, instanceId } = ApplianceMarkRequest.parse(req.body);
    res.json(await designs.reservePlacementMark(req.user.orgId, req.user.id, req.params.id!, roomId, instanceId, 'appliance'));
  })
);

router.patch(
  '/:id/world',
  validateParams(IdParam),
  validateBody(PatchWorldBodySchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchWorldBodySchema.parse(req.body);
    const ifMatch = req.header('if-match');
    const expectedRevision =
      body.expectedRevision ?? parseIfMatch(ifMatch);
    const { expectedRevision: _er, message, ...patch } = body;
    const detail = await designs.patchWorld(user.orgId, user.id, req.params.id!, {
      ...patch,
      message,
      ...(expectedRevision !== undefined ? { expectedRevision } : {}),
    });
    void scheduleWebhookDeliveries(user.orgId, 'design.updated', {
      designId: req.params.id,
      revision: detail.currentRevision,
      scope: 'world',
    });
    res.setHeader('ETag', `W/"${detail.currentRevision}"`).json(detail);
  })
);

router.delete(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    await designs.remove(user.orgId, user.id, req.params.id!);
    res.status(204).end();
  })
);

router.get(
  '/:id/versions',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await designs.listVersions(user.orgId, req.params.id!);
    res.json({ items });
  })
);

const VersionDiffParams = z.object({
  id: z.string().min(1).max(128),
  va: z.string().min(1).max(128),
  vb: z.string().min(1).max(128),
});

router.get(
  '/:id/versions/:va/diff/:vb',
  validateParams(VersionDiffParams),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const diff = await designs.diffVersions(user.orgId, req.params.id!, req.params.va!, req.params.vb!);
    res.json(diff);
  })
);

router.post(
  '/:id/restore/:versionId',
  validateParams(VersionParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const detail = await designs.restoreVersion(
      user.orgId,
      user.id,
      req.params.id!,
      req.params.versionId!
    );
    res.setHeader('ETag', `W/"${detail.currentRevision}"`).json(detail);
  })
);

const SendToProductionBody = z.object({
  designRevision: z.number().int().positive().optional(),
  /** BI-P2 — `cloned` is reserved for future fork semantics; both pin a DesignVersion today. */
  mode: z.enum(['shared', 'cloned']).default('shared'),
});

router.post(
  '/:id/send-to-production',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(SendToProductionBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = SendToProductionBody.parse(req.body);
    const result = await sendDesignToProduction(user.orgId, user.id, req.params.id!, {
      mode: body.mode,
      designRevision: body.designRevision,
    });
    res.status(result.created ? 201 : 200).json(result);
  })
);

// ---------------------------------------------------------------------------
// LamnaPlus integration: link metadata + push cutlist.
// ---------------------------------------------------------------------------

const LinkBody = z.object({
  lamnaPlusSpaceId: z.union([z.coerce.number().int().min(1), z.null()]).optional(),
  lamnaPlusModuleId: z.union([z.coerce.number().int().min(1), z.null()]).optional(),
});

router.get(
  '/:id/lamnaplus-link',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const design = await (prisma as any).design.findFirst({
      where: { id: req.params.id!, orgId: user.orgId },
      select: {
        id: true,
        projectId: true,
        lamnaPlusSpaceId: true,
        lamnaPlusModuleId: true,
        lamnaPlusCutlistIds: true,
        lamnaPlusLastPushAt: true,
        project: { select: { id: true, name: true, lamnaPlusProjectId: true } },
      },
    });
    if (!design) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    let cutlistIds: string[] = [];
    if (design.lamnaPlusCutlistIds) {
      try {
        const parsed = JSON.parse(design.lamnaPlusCutlistIds);
        if (Array.isArray(parsed)) cutlistIds = parsed.map(String);
      } catch {
        // ignore
      }
    }
    res.json({
      designId: design.id,
      projectId: design.projectId,
      project: design.project
        ? {
            id: design.project.id,
            name: design.project.name,
            lamnaPlusProjectId: design.project.lamnaPlusProjectId,
          }
        : null,
      lamnaPlusSpaceId: design.lamnaPlusSpaceId,
      lamnaPlusModuleId: design.lamnaPlusModuleId,
      lamnaPlusCutlistIds: cutlistIds,
      lamnaPlusLastPushAt: design.lamnaPlusLastPushAt
        ? new Date(design.lamnaPlusLastPushAt).toISOString()
        : null,
    });
  })
);

router.put(
  '/:id/lamnaplus-link',
  validateParams(IdParam),
  validateBody(LinkBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = LinkBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.update({
      where: { id: req.params.id! },
      data: {
        ...(body.lamnaPlusSpaceId !== undefined
          ? { lamnaPlusSpaceId: body.lamnaPlusSpaceId == null ? null : String(body.lamnaPlusSpaceId) }
          : {}),
        ...(body.lamnaPlusModuleId !== undefined
          ? { lamnaPlusModuleId: body.lamnaPlusModuleId == null ? null : String(body.lamnaPlusModuleId) }
          : {}),
      },
      select: { id: true, lamnaPlusSpaceId: true, lamnaPlusModuleId: true },
    });
    res.json(updated);
  })
);

const PushBody = z.object({
  spaceId: z.coerce.number().int().min(1).optional(),
  moduleId: z.union([z.coerce.number().int().min(1), z.null()]).optional(),
  dryRun: z.boolean().optional(),
});

router.post(
  '/:id/push-cutlist',
  validateParams(IdParam),
  validateBody(PushBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PushBody.parse(req.body);
    const result = await pushDesignCutlist(
      { id: user.id, orgId: user.orgId, token: user.token },
      req.params.id!,
      {
        spaceId: body.spaceId,
        moduleId: body.moduleId,
        dryRun: body.dryRun,
      }
    );
    res.json(result);
  })
);

const ReleaseBody = z.object({
  drawingIssueId: z.string().uuid().optional(),
  productionDesignId: z.string().min(1).max(128).optional(),
  designRevision: z.number().int().positive().optional(),
  dryRun: z.boolean().optional(),
  notes: z.string().max(2000).optional(),
  workscopeId: z.string().max(64).optional(),
  reapproveManufacturing: z.boolean().optional(),
});

router.post(
  '/:id/release-to-factory',
  validateParams(IdParam),
  validateBody(ReleaseBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = ReleaseBody.parse(req.body);
    const result = await releaseDesignToFactory(
      { id: user.id, orgId: user.orgId, token: user.token },
      req.params.id!,
      body
    );
    res.status(result.idempotent ? 200 : 201).json(result);
  })
);

const FactoryBlockerBody = z.object({
  station: z.string().min(1).max(64),
  panelIdentifier: z.string().max(128).optional(),
  message: z.string().min(1).max(2000),
});

router.post(
  '/:id/factory-blocker',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(FactoryBlockerBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = FactoryBlockerBody.parse(req.body);
    const result = await raiseFactoryBlocker(user, req.params.id!, body);
    res.status(201).json({ ok: true, ...result });
  })
);

/** Track 7.1 — tokenized share links under /designs/:id (not /share/designs/:id). */
router.post(
  '/:id/share-links',
  validateParams(IdParam),
  validateBody(ShareCreateBody),
  asyncHandler(async (req, res) => mintShareToken(req, res))
);

router.post(
  '/:id/revoke-share',
  validateParams(IdParam),
  validateBody(ShareRevokeBody),
  asyncHandler(async (req, res) => revokeShareTokenRoute(req, res))
);

function parseIfMatch(header: string | undefined): number | undefined {
  if (!header) return undefined;
  // Accept both `W/"42"` and `"42"` and bare `42`.
  const m = header.match(/(?:W\/)?"?(\d+)"?/);
  return m && m[1] ? Number(m[1]) : undefined;
}

export default router;
