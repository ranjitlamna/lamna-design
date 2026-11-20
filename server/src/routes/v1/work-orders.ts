import { Router } from 'express';
import type { Request } from 'express';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { BadRequest, Forbidden, NotFound, Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import * as audit from '../../services/audit.service.js';
import * as notifications from '../../services/notifications.service.js';
import { logOpsEvent, logOpsWarn } from '../../services/observability.service.js';
import { scheduleWebhookDeliveries } from '../../services/webhook-delivery.service.js';
import { recordMesUsage } from '../../services/mes-usage.service.js';
import { validateWorkOrderProductionDesignGate } from '../../services/production-design-gate.js';
import {
  buildCncBundleText,
  buildSawLayoutAppendix,
  normalizeBundleFormats,
  parseCncExportFormats,
} from '../../services/cnc/cnc-bundle.service.js';
import {
  isCncBundleFormat,
  parseArtifactArray,
  readFactoryHandoffMeta,
  upsertFactoryHandoffMeta,
  type CncBundleFormat,
  type EnrichedCutlistRow,
  WORK_ORDER_STATES,
  canTransition,
  explodeRowsForStation,
  missingPanelKeys,
  packingCartons,
  packagingMetrics,
  type PackRow,
} from '@lamna/parametric';
import type { CutlistRow, DesignState } from '@lamna/types';
import { evaluateRulesForDesign } from '../../services/mfg-workorder-eval.service.js';
import { listCutPanelKeys, listPanelKeysByKind, markPanelCut, markPanelStage, panelRowKey } from '../../services/panel-cut.service.js';
import { buildEdgebandBundleCsv } from '../../services/edgeband/edgeband-bundle.service.js';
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
  keys: { designId: string; pinnedDesignRevision: number | null },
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
    if (pinnedVer) pinnedState = JSON.parse(pinnedVer.state) as DesignState;
  }
  if (!pinnedState && liveStateJson) {
    pinnedState = JSON.parse(liveStateJson) as DesignState;
  }
  return pinnedState;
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
        design: { include: { currentVersion: { select: { revision: true } } } },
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
    const updated = await prisma.workOrder.update({
      where: { id: wo.id },
      data: { pinnedDesignRevision: liveRev },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.resync',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { fromRevision: wo.pinnedDesignRevision, toRevision: liveRev },
    });
    logOpsEvent('work_order', 'resync', {
      orgId: user.orgId,
      workOrderId: wo.id,
      designId: wo.designId,
      toRevision: liveRev,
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
        const hash = hashDesignCutlist(JSON.parse(evaluationStateJson) as DesignState);
        await prisma.workOrder.update({
          where: { id: wo.id },
          data: {
            artifacts: JSON.stringify(
              upsertFactoryHandoffMeta([], {
                cutlistHash: hash,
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
        { designId: wo.designId, pinnedDesignRevision: wo.pinnedDesignRevision },
        full?.design.currentVersion?.state
      );
      if (pinnedState) {
        const packRows = enrichedToPackRows(evaluateRulesForDesign(pinnedState).enriched);
        const cutKeys = await listCutPanelKeys(user.orgId, wo.id);
        const missing = missingPanelKeys(packRows, cutKeys);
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
    const keep = readFactoryHandoffMeta(parseArtifactArray(wo.artifacts));
    const next = keep
      ? upsertFactoryHandoffMeta(stamped, {
          cutlistHash: keep.cutlistHash,
          pinnedRevision: keep.pinnedRevision,
          nestUtilizationPct: keep.nestUtilizationPct,
          createdAt: keep.createdAt,
        })
      : stamped;
    // Use raw cast to bypass client-type lag if `artifacts` column was just
    // added via prisma db push but not yet reflected in the generated client.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).workOrder.update({
      where: { id: wo.id },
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
      { designId: wo.designId, pinnedDesignRevision: wo.pinnedDesignRevision },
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
    const missingCutKeys = missingPanelKeys(packRows, cutPanelKeys);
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

    if (drift && liveStateJson) {
      const liveEval = evaluateRulesForDesign(JSON.parse(liveStateJson) as DesignState);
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

    res.json({
      pinnedRevision: wo.pinnedDesignRevision,
      liveRevision: liveRev,
      drift,
      liveSummary,
      cutPanelKeys,
      cutCount: cutPanelKeys.length,
      drillPanelKeys,
      qcPanelKeys,
      packedPanelKeys,
      missingCutKeys,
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

    const pinnedState = await loadPinnedDesignState(
      { designId: wo.designId, pinnedDesignRevision: wo.pinnedDesignRevision },
      wo.design.currentVersion?.state
    );
    if (!pinnedState) throw BadRequest('No design snapshot for this work order.');

    const evalResult = evaluateRulesForDesign(pinnedState);
    const row = evalResult.enriched.find((r) => panelRowKey(r) === body.panelKey);
    if (!row) {
      throw BadRequest('Panel key is not on this work order cutlist.');
    }

    const result = await markPanelCut({
      orgId: user.orgId,
      workOrderId: wo.id,
      panelKey: body.panelKey,
      panel: row.panel,
      actorId: user.id,
      quantity: row.copies,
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

    const pinnedState = await loadPinnedDesignState(
      { designId: wo.designId, pinnedDesignRevision: wo.pinnedDesignRevision },
      wo.design.currentVersion?.state
    );
    if (!pinnedState) throw BadRequest('No design snapshot for this work order.');

    const evalResult = evaluateRulesForDesign(pinnedState);
    const row = evalResult.enriched.find((r) => panelRowKey(r) === body.panelKey);
    if (!row) {
      throw BadRequest('Panel key is not on this work order cutlist.');
    }

    const result = await markPanelStage({
      orgId: user.orgId,
      workOrderId: wo.id,
      panelKey: body.panelKey,
      kind: body.kind,
      panel: row.panel,
      actorId: user.id,
      quantity: row.copies,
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

/**
 * Build a server-side CNC bundle from the work order's **pinned** design
 * snapshot, persist it under `UPLOAD_DIR/work-orders/<id>/`, append a
 * `cnc_bundle` artifact, and return the updated work order row.
 */
router.post(
  '/:id/cnc-bundle',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(CncBundleAttachBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CncBundleAttachBody.parse(req.body);

    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: {
          select: {
            name: true,
            currentVersion: { select: { revision: true, state: true } },
          },
        },
      },
    });
    if (!wo) throw NotFound('Work order not found');

    const allowed = parseCncExportFormats();
    if (allowed.length === 0) {
      logOpsWarn('cnc', 'disabled', { orgId: user.orgId, workOrderId: wo.id });
      throw Forbidden(
        'CNC bundle exports are disabled for this deployment (set CNC_EXPORT_FORMATS).'
      );
    }

    const requestedRaw = body.formats?.filter((f): f is CncBundleFormat => isCncBundleFormat(f));
    const formats =
      requestedRaw && requestedRaw.length > 0
        ? normalizeBundleFormats(requestedRaw, allowed)
        : normalizeBundleFormats(undefined, allowed);
    if (!formats.length) {
      throw BadRequest('No CNC formats matched the request against the allowed set.');
    }

    const pinnedState = await loadPinnedDesignState(
      { designId: wo.designId, pinnedDesignRevision: wo.pinnedDesignRevision },
      wo.design.currentVersion?.state
    );
    if (!pinnedState) {
      throw BadRequest('No design snapshot is available for this work order.');
    }

    const evalResult = evaluateRulesForDesign(pinnedState);
    const rows = evalResult.enriched as CutlistRow[];
    const bundleText =
      buildCncBundleText(rows, formats, {
        project: wo.design.name ?? undefined,
        author: user.id,
        pgmxFull: env.LAMNA_FF_PGMX_FULL,
      }) + buildSawLayoutAppendix(rows);

    const revTag = wo.pinnedDesignRevision != null ? String(wo.pinnedDesignRevision) : 'live';
    const filename = `cnc-bundle-r${revTag}-${Date.now()}.txt`;
    const relPath = `/uploads/work-orders/${wo.id}/${filename}`;
    const dir = path.resolve(env.UPLOAD_DIR, 'work-orders', wo.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, filename), bundleText, 'utf8');

    const publicUrl = publicAssetUrl(req, relPath);
    const newArtifact = {
      kind: 'cnc_bundle' as const,
      url: publicUrl,
      filename,
      createdAt: new Date().toISOString(),
    };
    ArtifactSchema.parse({
      kind: newArtifact.kind,
      url: newArtifact.url,
      filename: newArtifact.filename,
    });

    const existing = parseArtifactsColumn(wo.artifacts);
    const merged = [...existing, newArtifact];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).workOrder.update({
      where: { id: wo.id },
      data: { artifacts: JSON.stringify(merged) },
    });

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.attachCncBundle',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { formats: formats.join(','), filename },
    });
    logOpsEvent('work_order', 'cnc_bundle_attached', {
      orgId: user.orgId,
      workOrderId: wo.id,
      designId: wo.designId,
      formatCount: formats.length,
    });
    void scheduleWebhookDeliveries(user.orgId, 'work_order.updated', {
      workOrderId: updated.id,
      designId: updated.designId,
      state: updated.state,
      kind: 'cnc_bundle_attached',
      formatCount: formats.length,
      filename,
    });

    res.status(201).json(updated);
  })
);

const EdgebandBundleBody = z.object({
  format: z.enum(['neutral', 'homag', 'biesse']).optional(),
});

/**
 * Build edgebander program CSV from pinned cutlist + append `edgeband_csv` artifact.
 */
router.post(
  '/:id/edgeband-bundle',
  requireRole('production'),
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const formatParsed = EdgebandBundleBody.safeParse(req.body ?? {});
    const format = formatParsed.success ? formatParsed.data.format ?? 'neutral' : 'neutral';

    const wo = await prisma.workOrder.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      include: {
        design: {
          select: {
            name: true,
            currentVersion: { select: { revision: true, state: true } },
          },
        },
      },
    });
    if (!wo) throw NotFound('Work order not found');

    const pinnedState = await loadPinnedDesignState(
      { designId: wo.designId, pinnedDesignRevision: wo.pinnedDesignRevision },
      wo.design.currentVersion?.state
    );
    if (!pinnedState) throw BadRequest('No design snapshot is available for this work order.');

    const evalResult = evaluateRulesForDesign(pinnedState);
    const csv = buildEdgebandBundleCsv(evalResult.enriched, {
      project: wo.design.name ?? undefined,
      designRevision: wo.pinnedDesignRevision ?? undefined,
      format,
    });

    const revTag = wo.pinnedDesignRevision != null ? String(wo.pinnedDesignRevision) : 'live';
    const filename = `edgeband-${format}-r${revTag}-${Date.now()}.csv`;
    const relPath = `/uploads/work-orders/${wo.id}/${filename}`;
    const dir = path.resolve(env.UPLOAD_DIR, 'work-orders', wo.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, filename), csv, 'utf8');

    const publicUrl = publicAssetUrl(req, relPath);
    const newArtifact = {
      kind: 'edgeband_csv' as const,
      url: publicUrl,
      filename,
      createdAt: new Date().toISOString(),
    };
    ArtifactSchema.parse(newArtifact);

    const existing = parseArtifactsColumn(wo.artifacts);
    const merged = [...existing, newArtifact];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).workOrder.update({
      where: { id: wo.id },
      data: { artifacts: JSON.stringify(merged) },
    });

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'workOrder.attachEdgebandBundle',
      subjectType: 'WorkOrder',
      subjectId: wo.id,
      meta: { filename },
    });

    res.status(201).json(updated);
  })
);

export default router;
