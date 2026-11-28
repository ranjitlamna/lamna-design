import { stationPieces, stationProgress, stationMarkTarget } from '../../services/station-pieces.js';
import { Router } from 'express';
import type { Request } from 'express';


import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { BadRequest, Conflict, Forbidden, NotFound, Unauthorized } from '../../errors.js';
import { emitWorktopDxf } from '@lamna/dwg';
import { buildWorktopArchive } from '../../services/worktop-archive.js';
import { deliverWorktopArchive, fetchFactoryZip, verifyShopRelease, factoryFormats } from '../../services/lamnaplus-cutlist.service.js';
import { withFactoryReleaseLock } from '../../services/factory-release-lock.js';
import { requireRole } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import * as audit from '../../services/audit.service.js';
import * as notifications from '../../services/notifications.service.js';
import { logOpsEvent, logOpsWarn } from '../../services/observability.service.js';
import { scheduleWebhookDeliveries } from '../../services/webhook-delivery.service.js';
import { recordMesUsage } from '../../services/mes-usage.service.js';
import { validateWorkOrderProductionDesignGate } from '../../services/production-design-gate.js';
import { compareHardwareRevisions } from '../../services/hardware-revision.js';
import { dispositionUpdate } from '../../services/factory-disposition.js';
import {
  parseCncExportFormats,
} from '../../services/cnc/cnc-bundle.service.js';
import {
  parseArtifactArray,
  readIssueEnvelope,
  FACTORY_HANDOFF_KIND,
  ISSUE_ENVELOPE_KIND,
  readFactoryHandoffMeta,
  resolveWorkscopeRooms, firstDrawingGeometryIssue,
  buildHardwareSchedule,
  worktopIssueConflicts,
  upsertFactoryHandoffMeta,
  type EnrichedCutlistRow,
  WORK_ORDER_STATES,
  canTransition,
  explodeRowsForStation,
  packingCartons,
  packagingMetrics,
  type PackRow,
} from '@lamna/parametric';
import type { CutlistRow, DesignState } from '@lamna/types';
import { evaluateRulesForDesign } from '../../services/mfg-workorder-eval.service.js';
import { buildProductionPackageFromState } from '../../services/production-cutlist.service.js';
import { labelRoomLocations } from '@lamna/parametric';
import { listCutPanelKeys, listPanelKeysByKind, markPanelCut, markPanelStage } from '../../services/panel-cut.service.js';

import { hashDesignCutlist } from '../../services/cutlist-hash.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

const CoverageQuerySchema = z
  .object({
    withDiff: z.string().optional(),
  })
  .transform((o) => ({
    withDiff: o.withDiff === '1' || o.withDiff === 'true' || o.withDiff === 'yes',
  }));

const WorkOrderState = z.enum(WORK_ORDER_STATES);

const CreateSchema = z.object({
  designId: z.string().min(1).max(128),
  /** BI-P2: formal Production Design review row this WO is being created from. */
  productionDesignId: z.string().min(1).max(128).optional(),
  notes: z.string().max(2000).optional(),
  /** Bypass the manufacturing-rule review gate. Audited. */
  force: z.boolean().optional(),
});

/** WS-P0-02 — derive a stable searchable id + material tag for the coverage UI. */
function deriveMaterialTags(material: string): string[] {
  const tags = new Set<string>();
  const m = (material || '').toLowerCase();
  for (const t of m.split(/[\s/\-,]+/).filter((x) => x.length >= 2)) tags.add(t);
  if (/ply/.test(m)) tags.add('plywood');
  if (/mdf/.test(m)) tags.add('mdf');
  if (/lam/.test(m)) tags.add('laminate');
  if (/veneer/.test(m)) tags.add('veneer');
  if (/glass/.test(m)) tags.add('glass');
  if (/marble|granite|stone/.test(m)) tags.add('stone');
  if (/bwr|bwp|water/.test(m)) tags.add('water-resistant');
  return [...tags];
}

function slimEnrichedRow(r: EnrichedCutlistRow) {
  return {
    /** WS-P0-02 — stable per-panel id used by the coverage search box. */
    panelId: `${r.panel}|${r.length}|${r.width}|${r.thick}|${r.material}`,
    panel: r.panel,
    copies: r.copies,
    width: r.width,
    length: r.length,
    thick: r.thick,
    material: r.material,
    /** WS-P0-02 — derived tag list (`plywood`, `bwr`, `mdf` …) for `materialTag:` filter. */
    materialTags: deriveMaterialTags(r.material),
    info: r.info,
    premillMm: r.premillMm,
    connectorSku: r.connectorSku,
    hardwareSku: r.hardwareSku,
    cncTags: r.cncTags,
    reviewFlags: r.reviewFlags,
    publishBlockReasons: r.publishBlockReasons,
    appliedRules: r.appliedRules,
  };
}

function cutlistRowKey(r: Pick<EnrichedCutlistRow, 'panel' | 'length' | 'width' | 'thick' | 'material'>): string {
  return `${r.panel}|${r.length}|${r.width}|${r.thick}|${r.material}`;
}

function computeRowDiff(pinned: EnrichedCutlistRow[], live: EnrichedCutlistRow[]) {
  const pm = new Map(pinned.map((r) => [cutlistRowKey(r), slimEnrichedRow(r)]));
  const lm = new Map(live.map((r) => [cutlistRowKey(r), slimEnrichedRow(r)]));
  const added = [...lm.keys()].filter((k) => !pm.has(k)).map((k) => lm.get(k)!);
  const removed = [...pm.keys()].filter((k) => !lm.has(k)).map((k) => pm.get(k)!);
  const changed: Array<{ key: string; panel: string; fields: string[] }> = [];
  for (const [k, lv] of lm) {
    const pv = pm.get(k);
    if (!pv) continue;
    const fields: string[] = [];
    const pushDiff = (label: string, a: unknown, b: unknown) => {
      if (a !== b) fields.push(`${label}: ${String(a)} → ${String(b)}`);
    };
    pushDiff('copies', pv.copies, lv.copies);
    pushDiff('premillMm', pv.premillMm, lv.premillMm);
    pushDiff('connectorSku', pv.connectorSku, lv.connectorSku);
    pushDiff('hardwareSku', pv.hardwareSku, lv.hardwareSku);
    pushDiff('info', pv.info, lv.info);
    const flagsEq = JSON.stringify(pv.reviewFlags) === JSON.stringify(lv.reviewFlags);
    if (!flagsEq) fields.push('reviewFlags changed');
    const pubEq = JSON.stringify(pv.publishBlockReasons) === JSON.stringify(lv.publishBlockReasons);
    if (!pubEq) fields.push('publishBlockReasons changed');
    if (fields.length) changed.push({ key: k, panel: lv.panel, fields });
  }
  return { added, removed, changed };
}

function coverageWireFromEval(result: ReturnType<typeof evaluateRulesForDesign>) {
  return {
    rowCount: result.rowCount,
    coverage: result.coverage,
    flagged: result.flagged.map((r) => ({ panel: r.panel, reviewFlags: r.reviewFlags })),
    publishBlocked: result.publishBlocked.map((r) => ({
      panel: r.panel,
      publishBlockReasons: r.publishBlockReasons,
    })),
    enriched: result.enriched.map(slimEnrichedRow),
  };
}

async function loadPinnedDesignState(
  keys: { designId: string; pinnedDesignRevision: number | null; artifacts: string | null },
  liveStateJson: string | null | undefined
): Promise<DesignState | null> {
  let pinnedState: DesignState | null = null;
  if (keys.pinnedDesignRevision != null) {
    const pinnedVer = await prisma.designVersion.findUnique({
      where: {
        designId_revision: {
          designId: keys.designId,
          revision: keys.pinnedDesignRevision,
        },
      },
      select: { state: true },
    });
    if (!pinnedVer) throw Conflict('The pinned design revision is unavailable for this work order.');
    pinnedState = JSON.parse(pinnedVer.state) as DesignState;
    if (!pinnedState) throw Conflict('The pinned design snapshot is empty.');
  }
  if (!pinnedState && liveStateJson) {
    pinnedState = JSON.parse(liveStateJson) as DesignState;
  }
  if (!pinnedState) return null;
  const scopeId = readFactoryHandoffMeta(keys.artifacts)?.scopeId ?? pinnedState.activeWorkscopeId;
  if (scopeId && !pinnedState.workscopes?.some(scope => scope.id === scopeId)) {
    throw Conflict('The issued workscope is missing from the pinned revision.');
  }
  return { ...pinnedState, activeWorkscopeId: scopeId };
}

function parseArtifactsColumn(raw: string | null | undefined): unknown[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

router.get('/:id/drawing-source', validateParams(IdParam), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const wo = await prisma.workOrder.findFirst({ where: { id: req.params.id, orgId: req.user.orgId },
    select: { designId: true, pinnedDesignRevision: true, artifacts: true } });
  if (!wo) throw NotFound('Work order not found');
  const issue = readIssueEnvelope(parseArtifactArray(wo.artifacts));
  const revision = issue?.revision ?? wo.pinnedDesignRevision;
  if (!revision) throw Conflict('This order has no saved drawing revision.');
  const state = await loadPinnedDesignState({ ...wo, pinnedDesignRevision: revision, artifacts: issue ? null : wo.artifacts }, null);
  if (!state) throw Conflict('The drawing source is unavailable.');
  if (issue) {
    state.activeWorkscopeId = issue.scopeId === 'all' ? undefined : issue.scopeId;
    if (state.activeWorkscopeId && !state.workscopes?.some(s => s.id === state.activeWorkscopeId)) {
      throw Conflict('The original drawing scope is missing.');
    }
  }
  res.set('Cache-Control', 'private, no-store').json({ state, revision });
}));

const WorktopParams = IdParam.extend({
  revision: z.coerce.number().int().positive(), roomId: z.string().min(1).max(128), topId: z.string().min(1).max(128),
});

router.post('/:id/revisions/:revision/worktops/send', requireRole('production'),
  validateParams(WorktopParams.pick({ id: true, revision: true })), asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: { design: { select: { lamnaPlusProjectId: true, project: { select: { lamnaPlusProjectId: true } } } } },
    });
    if (!wo) throw NotFound('Work order not found');
    if (wo.pinnedDesignRevision !== Number(req.params.revision)) throw Conflict('Refresh the work order before sending its slabs.');
    const projectId = wo.design.lamnaPlusProjectId ?? wo.design.project?.lamnaPlusProjectId;
    if (!projectId) throw BadRequest('Link this design to a LamnaPlus project first.');
    const state = await loadPinnedDesignState(wo, null);
    if (!state) throw Conflict('The issued design snapshot is unavailable.');
    const archive = buildWorktopArchive(state, wo.designId, wo.pinnedDesignRevision, wo.id);
    if (!archive) throw NotFound('The issued workscope has no visible slabs.');
    const documentId = await withFactoryReleaseLock(user.orgId + ':' + wo.designId,
      () => deliverWorktopArchive(user.token!, projectId, archive));
    res.json({ projectId, documentId, filename: archive.name });
  })
);

router.get('/:id/revisions/:revision/rooms/:roomId/worktops/:topId/dxf',
  requireRole('production'), validateParams(WorktopParams), asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const wo = await prisma.workOrder.findFirst({ where: { id: req.params.id, orgId: req.user.orgId },
      select: { id: true, designId: true, artifacts: true, pinnedDesignRevision: true } });
    if (!wo) throw NotFound('Work order not found');
    if (wo.pinnedDesignRevision !== Number(req.params.revision)) throw Conflict('The work order revision changed. Refresh the production portal.');
    const state = await loadPinnedDesignState(wo, null);
    if (!state) throw Conflict('The pinned design snapshot is unavailable.');
    const room = resolveWorkscopeRooms(state).find(r => r.id === req.params.roomId);
    const top = room?.worktops?.find(t => t.id === req.params.topId && !t.hidden);
    if (!room || !top) throw NotFound('Worktop not found in the pinned workscope');
    const conflicts = worktopIssueConflicts({ ...room, worktops: [top] });
    if (conflicts.length) throw Conflict(conflicts.join('; '));
    const name = `wo-${wo.id}-r${wo.pinnedDesignRevision}-${room.id}-${top.id}`.replace(/[^a-z0-9_-]/gi, '_');
    res.attachment(name + '.dxf').type('application/dxf').send(emitWorktopDxf(room, top, name));
  })
);

function publicAssetUrl(req: Request, pathname: string): string {
  const xf = req.headers['x-forwarded-proto'];
  const proto =
    (typeof xf === 'string' && xf.split(',')[0]?.trim()) || req.protocol || 'http';
  const host = req.get('host') || `localhost:${env.PORT}`;
  return `${proto}://${host}${pathname}`;
}

const TransitionSchema = z.object({ state: WorkOrderState });

const ArtifactUrlSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine(
    (u) => /^https?:\/\//i.test(u) || u.startsWith('/'),
    'Artifact url must be absolute http(s) or root-relative'
  );

const ArtifactSchema = z.object({
  kind: z.enum([
    'cutlist_csv',
    'cutlist_tsv',
    'cix_bundle',
    'cnc_bundle',
    'edgeband_csv',
    'gcode',
    'labels_pdf',
    'quote_pdf',
    'other',
  ]),
  url: ArtifactUrlSchema,
  filename: z.string().max(200).optional(),
});

const CncBundleAttachBody = z.object({
  formats: z.array(z.string().max(32)).max(12).optional(),
});

const MarkPanelCutBody = z.object({
  panelKey: z.string().min(1).max(512),
});

const MarkPanelStageBody = z.object({
  panelKey: z.string().min(1).max(512),
  kind: z.enum(['panel.cut', 'panel.drill', 'panel.qc', 'panel.pack']),
});

function enrichedToPackRows(rows: EnrichedCutlistRow[]): PackRow[] {
  return rows.map((r) => ({
    panel: r.panel,
    length: r.length,
    width: r.width,
    thick: r.thick,
    material: r.material,
    copies: r.copies,
  }));
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await prisma.workOrder.findMany({
      where: { orgId: user.orgId },
      orderBy: { updatedAt: 'desc' },
      include: {
        design: {
          select: {
            id: true,
            name: true,
            currentVersion: { select: { revision: true } },
          },
        },
      },
    });
    res.json({ items });
  })
);

const ResyncBody = z.object({
  /** When set, must equal the design's current head revision (safety check). */
  expectedLiveRevision: z.number().int().optional(),
  /** keep-issued leaves the pin. accept-live moves the pin. Omitted keeps the old pin move. */
  disposition: z.enum(['keep-issued', 'accept-live']).optional(),
});

router.post(
  '/:id/resync',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(ResyncBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = ResyncBody.parse(req.body);
    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: { include: { currentVersion: { select: { revision: true, state: true } } } },
      },
    });
    if (!wo) throw NotFound('Work order not found');
    const liveRev = wo.design.currentVersion?.revision ?? null;
    if (liveRev == null) throw BadRequest('Design has no published revision');
    if (body.expectedLiveRevision != null && body.expectedLiveRevision !== liveRev) {
      throw BadRequest(
        `Live revision is ${liveRev}; refusing resync (stale expectedLiveRevision ${body.expectedLiveRevision}).`
      );
    }
    if (body.disposition !== 'keep-issued' && wo.pinnedDesignRevision !== liveRev) {
      const issued = await loadPinnedDesignState(wo, null);
      const scopeId = issued?.activeWorkscopeId;
      const live = JSON.parse(wo.design.currentVersion!.state) as DesignState;
      if (scopeId && !live.workscopes?.some(scope => scope.id === scopeId)) {
        throw Conflict('The issued workscope is missing from the live revision. Keep the issued revision or create a new work order.');
      }
      const issue = firstDrawingGeometryIssue(resolveWorkscopeRooms({ ...live, activeWorkscopeId: scopeId }));
      if (issue) throw BadRequest(issue);
    }
    const patch = body.disposition
      ? dispositionUpdate({
          disposition: body.disposition,
          pinnedRevision: wo.pinnedDesignRevision,
          liveRevision: liveRev,
          notes: wo.notes,
        })
      : { pinnedDesignRevision: liveRev };
    const updated = await prisma.workOrder.update({
      where: { id: wo.id },
      data: patch,
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.resync',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: {
        fromRevision: wo.pinnedDesignRevision,
        toRevision: updated.pinnedDesignRevision,
        disposition: body.disposition ?? 'accept-live',
      },
    });
    logOpsEvent('work_order', 'resync', {
      orgId: user.orgId,
      workOrderId: wo.id,
      designId: wo.designId,
      toRevision: updated.pinnedDesignRevision,
    });
    void scheduleWebhookDeliveries(user.orgId, 'work_order.updated', {
      workOrderId: updated.id,
      designId: updated.designId,
      state: updated.state,
      kind: 'resync',
    });
    res.json(updated);
  })
);

router.get(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: {
          select: {
            id: true,
            name: true,
            currentVersion: { select: { revision: true } },
          },
        },
      },
    });
    if (!wo) throw NotFound('Work order not found');
    res.json(wo);
  })
);

router.post(
  '/',
  requireRole('designer'),
  validateBody(CreateSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateSchema.parse(req.body);
    const productionDesign = body.productionDesignId
      ? await prisma.productionDesign.findFirst({
          where: { id: body.productionDesignId, orgId: user.orgId },
          include: {
            version: true,
            design: { include: { currentVersion: true } },
          },
        })
      : null;
    if (body.productionDesignId && !productionDesign) {
      throw NotFound('Production design not found');
    }
    const productionDesignGateError = validateWorkOrderProductionDesignGate({
      requireProductionDesign: env.REQUIRE_PRODUCTION_DESIGN_FOR_WO,
      requestedDesignId: body.designId,
      requestedProductionDesignId: body.productionDesignId,
      productionDesign,
    });
    if (productionDesignGateError) {
      throw BadRequest(productionDesignGateError);
    }

    const design = productionDesign
      ? productionDesign.design
      : await prisma.design.findFirst({
          where: { id: body.designId, orgId: user.orgId },
          include: { currentVersion: true },
        });
    if (!design) throw NotFound('Design not found');

    // Publish gate: refuse when the design's mfg-rule pass flags any panel
    // for review unless the caller explicitly forces. Coverage summary is
    // returned to the client either way so the UI can show what fired.
    let coverage: Record<string, number> = {};
    let flaggedCount = 0;
    let publishBlockedCount = 0;
    const evaluationStateJson = productionDesign?.version.state ?? design.currentVersion?.state;
    if (evaluationStateJson) {
      try {
        const state = JSON.parse(evaluationStateJson) as DesignState;
        const issue = firstDrawingGeometryIssue(resolveWorkscopeRooms(state));
        if (issue) throw BadRequest(issue);
        const result = evaluateRulesForDesign(state);
        coverage = result.coverage;
        flaggedCount = result.flagged.length;
        publishBlockedCount = result.publishBlocked.length;
        if (publishBlockedCount > 0) {
          const sample = result.publishBlocked
            .slice(0, 3)
            .map(
              (r) =>
                `${r.panel}: ${(r.publishBlockReasons ?? []).join('; ')}`
            )
            .join(' · ');
          throw BadRequest(
            `Design has ${publishBlockedCount} panel(s) blocked by manufacturing rules (work orders are not allowed). ` +
              (sample ? `${sample}${publishBlockedCount > 3 ? ' …' : ''}` : '')
          );
        }
        if (flaggedCount > 0 && !body.force) {
          throw BadRequest(
            `Design has ${flaggedCount} panel(s) flagged for production review. ` +
              `Resolve in the Cutlist panel or pass force=true.`
          );
        }
      } catch (err) {
        // JSON parse / rule evaluation should not silently swallow gate failures.
        if (err && typeof err === 'object' && 'status' in err) throw err;
      }
    }

    const pinnedDesignRevision =
      productionDesign?.version.revision ?? design.currentVersion?.revision ?? 0;
    const wo = await prisma.$transaction(async (tx) => {
      const created = await tx.workOrder.create({
        data: {
          orgId: user.orgId,
          designId: design.id,
          notes: body.notes ?? null,
          pinnedDesignRevision,
          productionDesignId: productionDesign?.id ?? null,
        },
      });
      if (productionDesign) {
        await tx.productionDesign.update({
          where: { id: productionDesign.id },
          data: {
            workOrderId: created.id,
            status: 'verified',
            verifiedAt: new Date(),
            verifiedByUserId: user.id,
          },
        });
      }
      return created;
    });
    if (evaluationStateJson) {
      try {
        const issue = JSON.parse(evaluationStateJson) as DesignState;
        const scope = issue.workscopes?.find(item => item.id === issue.activeWorkscopeId);
        const hash = hashDesignCutlist(issue);
        await prisma.workOrder.update({
          where: { id: wo.id },
          data: {
            artifacts: JSON.stringify(
              upsertFactoryHandoffMeta([], {
                cutlistHash: hash,
                ...(scope ? { scopeId: scope.id, scopeName: scope.name } : {}),
                pinnedRevision: pinnedDesignRevision,
                createdAt: new Date().toISOString(),
              })
            ),
          },
        });
      } catch {
        // Pin still recorded on WO; hash is best-effort.
      }
    }
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.create',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: {
        coverage,
        flaggedCount,
        publishBlockedCount,
        forced: !!body.force,
        productionDesignId: productionDesign?.id ?? null,
        source: productionDesign ? 'productionDesign.workOrderCreate' : 'direct',
      },
    });
    void scheduleWebhookDeliveries(user.orgId, 'work_order.updated', {
      workOrderId: wo.id,
      designId: wo.designId,
      state: wo.state,
      kind: 'created',
      productionDesignId: productionDesign?.id ?? null,
    });
    logOpsEvent('work_order', 'created', {
      orgId: user.orgId,
      workOrderId: wo.id,
      designId: wo.designId,
      pinnedDesignRevision,
    });
    await recordMesUsage({
      orgId: user.orgId,
      kind: 'wo.created',
      subjectId: wo.id,
      meta: {
        designId: wo.designId,
        productionDesignId: productionDesign?.id ?? null,
        billing: 'per_wo',
        source: productionDesign ? 'productionDesign.workOrderCreate' : 'direct',
      },
    });
    res.status(201).json({ ...wo, coverage, flaggedCount, publishBlockedCount });
  })
);

router.patch(
  '/:id/transition',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(TransitionSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!wo) throw NotFound('Work order not found');
    const next = TransitionSchema.parse(req.body).state;
    await verifyShopRelease(user.token,wo);
    if (!canTransition(wo.state, next))
      return res
        .status(409)
        .json({ error: { code: 'INVALID_TRANSITION', message: `Cannot move from ${wo.state} to ${next}` } });
    if (next === 'shipped') {
      const full = await prisma.workOrder.findFirst({
        where: { id: wo.id },
        include: { design: { include: { currentVersion: { select: { state: true } } } } },
      });
      const pinnedState = await loadPinnedDesignState(
        wo,
        full?.design.currentVersion?.state
      );
      if (pinnedState) {
        const pieces = stationPieces(buildProductionPackageFromState(pinnedState, undefined, true).rows);
        const cutKeys = await listCutPanelKeys(user.orgId, wo.id);
        const missing = stationProgress(pieces, cutKeys).missing;
        if (missing.length > 0) {
          return res.status(409).json({
            error: {
              code: 'MISSING_PANELS',
              message: `${missing.length} panel(s) never scanned cut — cannot ship`,
              missing,
            },
          });
        }
      }
    }
    const updated = await prisma.workOrder.update({
      where: { id: wo.id },
      data: { state: next },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.transition',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { from: wo.state, to: next },
    });
    if (next === 'assembly' || next === 'qc' || next === 'dispatch' || next === 'shipped') {
      const titles: Record<string, string> = {
        assembly: `Work order ${wo.id.slice(-6)} ready for assembly`,
        qc: `Work order ${wo.id.slice(-6)} at QC`,
        dispatch: `Work order ${wo.id.slice(-6)} ready to pack`,
        shipped: `Work order ${wo.id.slice(-6)} shipped`,
      };
      await notifications
        .notifyOrg({
          orgId: user.orgId,
          kind: next === 'shipped' ? 'workorder.shipped' : 'workorder.ready',
          title: titles[next] ?? `Work order ${wo.id.slice(-6)} → ${next}`,
          href: `/designs/${wo.designId}`,
          meta: { workOrderId: wo.id, designId: wo.designId, state: next },
        })
        .catch(() => undefined);
    }
    void scheduleWebhookDeliveries(user.orgId, 'work_order.updated', {
      workOrderId: updated.id,
      designId: updated.designId,
      state: next,
      kind: 'transition',
    });
    void recordMesUsage({
      orgId: user.orgId,
      kind: 'wo.transition',
      subjectId: updated.id,
      meta: { from: wo.state, to: next, designId: updated.designId, actorId: user.id },
    });
    logOpsEvent('work_order', 'transition', {
      workOrderId: updated.id,
      designId: updated.designId,
      from: wo.state,
      to: next,
    });
    res.json(updated);
  })
);

/**
 * Attach (or replace) work-order artifacts. Body is an array — full replacement
 * semantics so the caller can confidently re-post after each manufacturing run.
 */
router.put(
  '/:id/artifacts',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(z.object({ artifacts: z.array(ArtifactSchema).max(50) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!wo) throw NotFound('Work order not found');
    const body = z
      .object({ artifacts: z.array(ArtifactSchema) })
      .parse(req.body);
    const stamped = body.artifacts.map((a) => ({
      ...a,
      createdAt: new Date().toISOString(),
    }));
    const receipts = parseArtifactArray(wo.artifacts).filter(item => {
      if (!item || typeof item !== 'object' || !('kind' in item)) return false;
      return item.kind === FACTORY_HANDOFF_KIND || item.kind === ISSUE_ENVELOPE_KIND;
    });
    const next = [...stamped, ...receipts];
    const updated = await prisma.workOrder.update({
      where: { id: wo.id, artifacts: wo.artifacts },
      data: { artifacts: JSON.stringify(next) },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.attachArtifacts',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { count: stamped.length },
    });
    void scheduleWebhookDeliveries(user.orgId, 'work_order.updated', {
      workOrderId: updated.id,
      designId: updated.designId,
      state: updated.state,
      kind: 'artifacts_attached',
      artifactCount: stamped.length,
    });
    res.json(updated);
  })
);

/**
 * Production-portal endpoint: returns the rule-enriched cutlist + coverage
 * summary for the design backing a work order. Read-only, accessible to
 * `production` role and above.
 */
router.get(
  '/:id/coverage',
  requireRole('production'),
  validateParams(IdParam),
  validateQuery(CoverageQuerySchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: {
          include: {
            currentVersion: { select: { revision: true, state: true } },
          },
        },
      },
    });
    if (!wo) throw NotFound('Work order not found');

    const liveRev = wo.design.currentVersion?.revision ?? null;
    const liveStateJson = wo.design.currentVersion?.state;
    const pinnedState = await loadPinnedDesignState(
      wo,
      liveStateJson
    );

    if (!pinnedState) {
      res.json({
        pinnedRevision: wo.pinnedDesignRevision,
        liveRevision: liveRev,
        drift: false,
        rowCount: 0,
        coverage: {},
        flagged: [],
        publishBlocked: [],
        enriched: [],
        cutPanelKeys: [],
        cutCount: 0,
        drillPanelKeys: [],
        qcPanelKeys: [],
        packedPanelKeys: [],
        missingCutKeys: [],
        pack: { metrics: { panelCount: 0, volumeM3: 0, totalAreaSqm: 0 }, cartons: [], exploded: [] },
        timeline: [],
      });
      return;
    }

    const pinnedEval = evaluateRulesForDesign(pinnedState);
    const wirePinned = coverageWireFromEval(pinnedEval);
    const [cutPanelKeys, drillPanelKeys, qcPanelKeys, packedPanelKeys, timelineRows] = await Promise.all([
      listCutPanelKeys(user.orgId, wo.id),
      listPanelKeysByKind(user.orgId, wo.id, 'panel.drill'),
      listPanelKeysByKind(user.orgId, wo.id, 'panel.qc'),
      listPanelKeysByKind(user.orgId, wo.id, 'panel.pack'),
      prisma.mesUsageRecord.findMany({
        where: { orgId: user.orgId, kind: 'wo.transition', subjectId: wo.id },
        orderBy: { recordedAt: 'asc' },
        take: 80,
      }),
    ]);
    const packRows = enrichedToPackRows(pinnedEval.enriched);
    const pack = {
      metrics: packagingMetrics(packRows),
      cartons: packingCartons(packRows),
      exploded: explodeRowsForStation(packRows),
    };
    const labelRows = buildProductionPackageFromState(pinnedState, undefined, true).rows;
    const pieces = stationPieces(labelRows);
    const cutProgress = stationProgress(pieces, cutPanelKeys);
    const timeline = timelineRows.map((row) => {
      let meta: Record<string, unknown> = {};
      try {
        meta = row.meta ? (JSON.parse(row.meta) as Record<string, unknown>) : {};
      } catch {
        meta = {};
      }
      return {
        at: row.recordedAt.toISOString(),
        from: typeof meta.from === 'string' ? meta.from : null,
        to: typeof meta.to === 'string' ? meta.to : null,
        trigger: typeof meta.trigger === 'string' ? meta.trigger : 'operator',
        actorId: typeof meta.actorId === 'string' ? meta.actorId : null,
      };
    });
    const drift =
      wo.pinnedDesignRevision != null &&
      liveRev != null &&
      liveRev !== wo.pinnedDesignRevision;

    const q = CoverageQuerySchema.parse(req.query);

    let liveSummary:
      | { rowCount: number; flaggedCount: number; publishBlockedCount: number }
      | undefined;
    let liveEnriched: ReturnType<typeof slimEnrichedRow>[] | undefined;
    let rowDiff:
      | {
          added: ReturnType<typeof slimEnrichedRow>[];
          removed: ReturnType<typeof slimEnrichedRow>[];
          changed: Array<{ key: string; panel: string; fields: string[] }>;
        }
      | undefined;

    const liveState = drift && liveStateJson ? JSON.parse(liveStateJson) as DesignState : null;
    const scopeId = pinnedState.activeWorkscopeId;
    const liveScopeMissing = Boolean(liveState && scopeId && !liveState.workscopes?.some(scope => scope.id === scopeId));
    if (liveState && !liveScopeMissing) {
      const liveEval = evaluateRulesForDesign({ ...liveState, activeWorkscopeId: scopeId });
      liveSummary = {
        rowCount: liveEval.rowCount,
        flaggedCount: liveEval.flagged.length,
        publishBlockedCount: liveEval.publishBlocked.length,
      };
      if (q.withDiff) {
        liveEnriched = liveEval.enriched.map(slimEnrichedRow);
        rowDiff = computeRowDiff(pinnedEval.enriched, liveEval.enriched);
      }
    }

    const issuedRooms = wo.pinnedDesignRevision == null ? [] : resolveWorkscopeRooms(pinnedState);
    const hardwareSheets = issuedRooms.flatMap(room => (room.modules ?? []).flatMap(mod =>
      (mod.catalogAccessoryRefs ?? []).flatMap(ref => (ref.hardwareVariant?.sheets ?? []).map(sheet => ({
        room: room.name, moduleId: mod.id, sku: ref.hardwareSku ?? ref.catalogItemId, sheet,
      })))));
    res.json({
      pinnedRevision: wo.pinnedDesignRevision,
      liveRevision: liveRev,
      drift,
      liveScopeMissing,
      hardwareSchedule: buildHardwareSchedule(issuedRooms, pinnedState),
      labelRows,
      labelRoomLocations: labelRoomLocations(pinnedState),
      hardwareSheets,
      ...(q.withDiff && liveState && !liveScopeMissing ? {
        hardwareChanges: compareHardwareRevisions(issuedRooms, resolveWorkscopeRooms({ ...liveState, activeWorkscopeId: scopeId }), pinnedState, liveState),
      } : {}),
      liveSummary,
      worktops: wo.pinnedDesignRevision == null ? [] : resolveWorkscopeRooms(pinnedState).flatMap(room =>
        (room.worktops ?? []).flatMap((top, i) => top.hidden ? [] : [{
          roomId: room.id, topId: top.id, label: room.name + ' · Slab ' + (i + 1), material: top.material,
          finishRotationClockwiseDeg: top.finishRotationDeg ?? 0,
          finishRepeat: top.finishRepeat,
          thickness: top.thickness, openings: top.cutouts?.length ?? 0,
        }])),
      pieceCount: pieces.length,
      pieceCutCount: cutProgress.completed,
      cutPanelKeys: cutProgress.keys,
      cutCount: cutProgress.completeGroups.length,
      drillPanelKeys: stationProgress(pieces, drillPanelKeys).keys,
      qcPanelKeys: stationProgress(pieces, qcPanelKeys).keys,
      packedPanelKeys: stationProgress(pieces, packedPanelKeys).keys,
      missingCutKeys: cutProgress.missing,
      pack,
      timeline,
      ...(liveEnriched ? { liveEnriched } : {}),
      ...(rowDiff ? { rowDiff } : {}),
      ...wirePinned,
    });
  })
);

/**
 * Shop-floor: acknowledge a panel row as cut. Idempotent per `panelKey`.
 * Writes `panel.cut` to the MES ledger.
 */
router.post(
  '/:id/panels/mark-cut',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(MarkPanelCutBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = MarkPanelCutBody.parse(req.body);

    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: {
          select: {
            currentVersion: { select: { state: true } },
          },
        },
      },
    });
    if (!wo) throw NotFound('Work order not found');
    await verifyShopRelease(user.token,wo);

    const pinnedState = await loadPinnedDesignState(
      wo,
      wo.design.currentVersion?.state
    );
    if (!pinnedState) throw BadRequest('No design snapshot for this work order.');

    const pieces = stationPieces(buildProductionPackageFromState(pinnedState, undefined, true).rows);
    const target = stationMarkTarget(pieces, body.panelKey);
    if (!target) {
      throw BadRequest('Panel key is not on this work order cutlist.');
    }

    const result = await markPanelCut({
      orgId: user.orgId,
      workOrderId: wo.id,
      panelKey: body.panelKey,
      ...target,
      actorId: user.id,
    });

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.markPanelCut',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { panelKey: body.panelKey, alreadyCut: result.alreadyCut },
    });

    res.json(result);
  })
);

router.post(
  '/:id/panels/mark-stage',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(MarkPanelStageBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = MarkPanelStageBody.parse(req.body);

    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: {
          select: {
            currentVersion: { select: { state: true } },
          },
        },
      },
    });
    if (!wo) throw NotFound('Work order not found');
    await verifyShopRelease(user.token,wo);

    const pinnedState = await loadPinnedDesignState(
      wo,
      wo.design.currentVersion?.state
    );
    if (!pinnedState) throw BadRequest('No design snapshot for this work order.');

    const pieces = stationPieces(buildProductionPackageFromState(pinnedState, undefined, true).rows);
    const target = stationMarkTarget(pieces, body.panelKey);
    if (!target) {
      throw BadRequest('Panel key is not on this work order cutlist.');
    }

    const result = await markPanelStage({
      orgId: user.orgId,
      workOrderId: wo.id,
      panelKey: body.panelKey,
      kind: body.kind,
      ...target,
      actorId: user.id,
    });

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.markPanelStage',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { panelKey: body.panelKey, kind: body.kind, already: result.already },
    });

    res.json(result);
  })
);

/** Artifact links revalidate the Plus release every time an operator downloads a file. */
type ArtifactFamily='machining'|'edgeband';
async function releasedOrder(id: string | undefined, orgId: string) {
  IdParam.parse({id});
  const wo = await prisma.workOrder.findFirst({
    where: {id, orgId},
    include: {design:{select:{lamnaPlusProjectId:true,project:{select:{lamnaPlusProjectId:true}}}}},
  });
  if (!wo) throw NotFound('Work order not found');
  const issue=readIssueEnvelope(parseArtifactArray(wo.artifacts));
  const projectId = Number(issue?.projectId ?? wo.design.lamnaPlusProjectId ?? wo.design.project?.lamnaPlusProjectId);
  if (!projectId || !wo.releaseKey) throw Conflict('Reconcile this work order with its factory release.');
  return {projectId, releaseKey:wo.releaseKey};
}
function validateFormat(kind:ArtifactFamily, format:string, supported:readonly string[]) {
  if(!/^[a-z0-9_]+$/.test(format)) throw BadRequest('Invalid factory format');
  if(!supported.includes(format)) throw BadRequest('Unsupported factory format');
  if (kind==='machining' && !parseCncExportFormats(supported).includes(format)) throw Forbidden('CNC format disabled');
}
router.get('/:id/factory-artifact/:kind/:format', requireRole('production'), asyncHandler(async(req,res)=>{
  const user=req.user;
  if (!user?.token) throw Unauthorized();
  const kind=req.params.kind;
  if(kind!=='machining' && kind!=='edgeband') throw BadRequest('Invalid artifact family');
  const format=z.string().parse(req.params.format);
  validateFormat(kind,format,(await factoryFormats(user.token))[kind]);
  const order=await releasedOrder(req.params.id,user.orgId);
  const file=await fetchFactoryZip(user.token,order.projectId,kind,format,order.releaseKey);
  res.set('Cache-Control','private, no-store').attachment('factory-'+format+'.zip').send(file.bytes);
}));

for(const kind of ['machining','edgeband'] as const) {
  const route=kind==='machining'?'cnc-bundle':'edgeband-bundle';
  router.post('/:id/'+route,requireRole('production'),validateParams(IdParam),
    validateBody(kind==='machining'?CncBundleAttachBody:z.object({format:z.string().min(1).max(32).optional()})),
    asyncHandler(async(req,res)=>{
      const user=req.user;
      if(!user?.token) throw Unauthorized();
      const order=await releasedOrder(req.params.id,user.orgId);
      const supported=await factoryFormats(user.token);
      const formats:string[]=kind==='edgeband'?[req.body.format??'neutral']:
        req.body.formats?.length?req.body.formats:parseCncExportFormats(supported.machining);
      if(!formats.length) throw BadRequest('No enabled factory export format');
      const additions: Array<{kind:string; url:string; filename:string; createdAt:string}>=[];
      for(const format of new Set(formats)){
        if(!supported[kind].includes(format)) throw BadRequest('Unsupported Plus export format: '+format);
        validateFormat(kind,format,supported[kind]);
        await fetchFactoryZip(user.token,order.projectId,kind,format,order.releaseKey);
        const url=publicAssetUrl(req,req.baseUrl+'/'+encodeURIComponent(IdParam.parse(req.params).id)+'/factory-artifact/'+kind+'/'+format);
        additions.push({kind:kind==='machining'?'cnc_bundle':'edgeband_csv',url,filename:'factory-'+format+'.zip',createdAt:new Date().toISOString()});
      }
      const updated=await withFactoryReleaseLock('artifact:'+req.params.id,async()=>{
        const current=await prisma.workOrder.findFirstOrThrow({where:{id:req.params.id,orgId:user.orgId}});
        const existing=parseArtifactsColumn(current.artifacts);
        const fresh=additions.filter(a=>!existing.some((prior)=>typeof prior==='object' && prior!==null && 'url' in prior && prior.url===a.url));
        return fresh.length?prisma.workOrder.update({where:{id:current.id},data:{artifacts:JSON.stringify([...existing,...fresh])}}):current;
      });
      await audit.record({orgId:user.orgId,actorId:user.id,action:'workOrder.attachFactoryArtifact',subjectType:'WorkOrder',subjectId:updated.id,meta:{kind,formats:formats.join(',')}});
      res.status(201).json(updated);
    }));
}

export default router;
