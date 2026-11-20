import type { DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import { evaluateRulesForDesign } from './mfg-workorder-eval.service.js';
import { logOpsEvent } from './observability.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import { hashDesignCutlist } from './cutlist-hash.js';
import { parseArtifactArray, readFactoryHandoffMeta, resolveActiveWorkscope, upsertFactoryHandoffMeta } from '@lamna/parametric';
import { shouldRepublishExistingWo } from './production-design-republish.js';

export type ProductionDesignMode = 'shared' | 'cloned';

export async function upsertPendingProductionDesign(
  orgId: string,
  actorId: string,
  designId: string,
  opts: { mode: ProductionDesignMode }
): Promise<{ productionDesignId: string; created: boolean }> {
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId },
    select: { id: true, currentVersionId: true },
  });
  if (!design) throw NotFound('Design not found');
  if (!design.currentVersionId) throw BadRequest('Design has no saved revision to pin for production');

  const mode = opts.mode === 'cloned' ? 'cloned' : 'shared';

  const pending = await prisma.productionDesign.findFirst({
    where: { orgId, designId, status: 'pending' },
  });

  if (pending) {
    await prisma.productionDesign.update({
      where: { id: pending.id },
      data: {
        designVersionId: design.currentVersionId,
        mode,
      },
    });
    return { productionDesignId: pending.id, created: false };
  }

  const row = await prisma.productionDesign.create({
    data: {
      orgId,
      designId,
      designVersionId: design.currentVersionId,
      mode,
      status: 'pending',
      createdByUserId: actorId,
    },
  });
  return { productionDesignId: row.id, created: true };
}

export type ProductionDesignWorkOrderItem = {
  id: string;
  state: string;
  notes: string | null;
  scopeId: string | null;
  scopeName: string | null;
};

function workOrderListItem(wo: {
  id: string;
  state: string;
  notes: string | null;
  artifacts: string | null;
}): ProductionDesignWorkOrderItem {
  const meta = readFactoryHandoffMeta(wo.artifacts);
  return {
    id: wo.id,
    state: wo.state,
    notes: wo.notes,
    scopeId: meta?.scopeId ?? null,
    scopeName: meta?.scopeName ?? null,
  };
}

export async function listProductionDesigns(
  orgId: string,
  query: { status?: 'pending' | 'verified' }
): Promise<
  {
    id: string;
    designId: string;
    designName: string;
    mode: string;
    status: string;
    pinnedRevision: number;
    liveRevision: number | null;
    drift: boolean;
    workOrderId: string | null;
    workOrderState: string | null;
    workOrders: ProductionDesignWorkOrderItem[];
    cutlistHash: string | null;
    nestUtilizationPct: number | null;
    createdAt: Date;
    verifiedAt: Date | null;
  }[]
> {
  const where: { orgId: string; status?: string } = { orgId };
  if (query.status) where.status = query.status;

  const rows = await prisma.productionDesign.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    take: 200,
    include: {
      version: { select: { revision: true } },
      design: {
        select: {
          name: true,
          currentVersion: { select: { revision: true } },
        },
      },
      workOrder: { select: { id: true, state: true, notes: true, artifacts: true } },
      scopedWorkOrders: { select: { id: true, state: true, notes: true, artifacts: true } },
    },
  });

  return rows.map((r) => {
    const liveRev = r.design.currentVersion?.revision ?? null;
    const pinnedRev = r.version.revision;
    const drift = liveRev != null && pinnedRev < liveRev;
    const byId = new Map<string, ProductionDesignWorkOrderItem>();
    if (r.workOrder) byId.set(r.workOrder.id, workOrderListItem(r.workOrder));
    for (const wo of r.scopedWorkOrders) byId.set(wo.id, workOrderListItem(wo));
    const workOrders = [...byId.values()];
    return {
      id: r.id,
      designId: r.designId,
      designName: r.design.name,
      mode: r.mode,
      status: r.status,
      pinnedRevision: pinnedRev,
      liveRevision: liveRev,
      drift,
      workOrderId: r.workOrderId,
      workOrderState: r.workOrder?.state ?? null,
      workOrders,
      cutlistHash: readFactoryHandoffMeta(r.workOrder?.artifacts)?.cutlistHash ?? null,
      nestUtilizationPct: readFactoryHandoffMeta(r.workOrder?.artifacts)?.nestUtilizationPct ?? null,
      createdAt: r.createdAt,
      verifiedAt: r.verifiedAt,
    };
  });
}

/**
 * Production approves the pinned snapshot and creates (or resyncs) the draft work order.
 */
export async function verifyPublishProductionDesign(
  orgId: string,
  actorId: string,
  productionDesignId: string,
  opts?: { force?: boolean; workOrderId?: string }
) {
  const pd = await prisma.productionDesign.findFirst({
    where: { id: productionDesignId, orgId },
    include: {
      version: true,
      design: { include: { currentVersion: { select: { id: true, revision: true } } } },
    },
  });
  if (!pd) throw NotFound('Production design not found');
  const scopedRows = await prisma.workOrder.findMany({
    where: { productionDesignId: pd.id, orgId },
    select: { id: true },
  });
  const republish = shouldRepublishExistingWo(
    { workOrderId: pd.workOrderId, scopedWorkOrderIds: scopedRows.map((r) => r.id) },
    opts
  );
  if (!republish) {
    if (pd.status !== 'pending') throw BadRequest('This production design is not awaiting verification');
    if (pd.workOrderId) throw BadRequest('Work order already linked; refresh the page');
  }

  const force = opts?.force ?? false;
  let coverage: Record<string, number> = {};
  let flaggedCount = 0;
  let publishBlockedCount = 0;

  try {
    const state = JSON.parse(pd.version.state) as DesignState;
    const result = evaluateRulesForDesign(state);
    coverage = result.coverage;
    flaggedCount = result.flagged.length;
    publishBlockedCount = result.publishBlocked.length;
    if (publishBlockedCount > 0) {
      const sample = result.publishBlocked
        .slice(0, 3)
        .map((r) => `${r.panel}: ${(r.publishBlockReasons ?? []).join('; ')}`)
        .join(' · ');
      throw BadRequest(
        `Design has ${publishBlockedCount} panel(s) blocked by manufacturing rules (work orders are not allowed). ` +
          (sample ? `${sample}${publishBlockedCount > 3 ? ' …' : ''}` : '')
      );
    }
    if (flaggedCount > 0 && !force) {
      throw BadRequest(
        `Design has ${flaggedCount} panel(s) flagged for production review. ` +
          `Resolve in the designer cutlist view or pass force=true.`
      );
    }
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err) throw err;
  }

  const pinnedDesignRevision = republish
    ? (pd.design.currentVersion?.revision ?? pd.version.revision)
    : pd.version.revision;
  const pinVersionId = pd.design.currentVersion?.id ?? pd.designVersionId;

  if (republish && opts?.workOrderId) {
    const existing = await prisma.workOrder.findFirst({
      where: { id: opts.workOrderId, orgId },
    });
    if (!existing) throw NotFound('Linked work order not found');
    const linkedToPd = existing.id === pd.workOrderId || existing.productionDesignId === pd.id;
    if (!linkedToPd) throw BadRequest('Work order is not linked to this production design');
    const pinnedState = JSON.parse(pd.version.state) as DesignState;
    // Prefer live current version state when republishing.
    let liveState = pinnedState;
    if (pd.design.currentVersion?.id && pd.design.currentVersion.id !== pd.designVersionId) {
      const live = await prisma.designVersion.findFirst({
        where: { id: pd.design.currentVersion.id, designId: pd.designId },
        select: { state: true },
      });
      if (live?.state) liveState = JSON.parse(live.state) as DesignState;
    }
    const existingMeta = readFactoryHandoffMeta(existing.artifacts);
    if (existingMeta?.scopeId) {
      liveState = { ...liveState, activeWorkscopeId: existingMeta.scopeId };
    }
    const hash = hashDesignCutlist(liveState);
    const scope = resolveActiveWorkscope(liveState);
    const wo = await prisma.$transaction(async (tx) => {
      await tx.productionDesign.update({
        where: { id: pd.id },
        data: {
          designVersionId: pinVersionId,
          status: 'verified',
          verifiedAt: new Date(),
          verifiedByUserId: actorId,
        },
      });
      return tx.workOrder.update({
        where: { id: existing.id },
        data: {
          pinnedDesignRevision,
          productionDesignId: pd.id,
          artifacts: JSON.stringify(
            upsertFactoryHandoffMeta(parseArtifactArray(existing.artifacts), {
              cutlistHash: hash,
              pinnedRevision: pinnedDesignRevision,
              createdAt: new Date().toISOString(),
              ...(existingMeta?.scopeId
                ? { scopeId: existingMeta.scopeId, scopeName: existingMeta.scopeName }
                : scope?.id
                  ? { scopeId: scope.id, scopeName: scope.name }
                  : {}),
            })
          ),
        },
      });
    });
    await audit.record({
      orgId,
      actorId,
      action: 'productionDesign.verifyPublish',
      subjectType: 'ProductionDesign',
      subjectId: pd.id,
      meta: { workOrderId: wo.id, designId: pd.designId, pinnedDesignRevision, republished: true },
    });
    return {
      workOrder: wo,
      workOrders: [workOrderListItem(wo)],
      coverage,
      flaggedCount,
      publishBlockedCount,
      productionDesignId: pd.id,
      republished: true,
    };
  }

  const { primary: wo, extras: extraWos } = await prisma.$transaction(async (tx) => {
    const created = await tx.workOrder.create({
      data: {
        orgId,
        designId: pd.designId,
        notes: null,
        pinnedDesignRevision,
        productionDesignId: pd.id,
      },
    });
    await tx.productionDesign.update({
      where: { id: pd.id },
      data: {
        workOrderId: created.id,
        status: 'verified',
        verifiedAt: new Date(),
        verifiedByUserId: actorId,
      },
    });
    const pinnedState = JSON.parse(pd.version.state) as DesignState;
    const scope = resolveActiveWorkscope(pinnedState);
    const hash = hashDesignCutlist(pinnedState);
    const primary = await tx.workOrder.update({
      where: { id: created.id },
      data: {
        artifacts: JSON.stringify(
          upsertFactoryHandoffMeta(parseArtifactArray(created.artifacts), {
            cutlistHash: hash,
            pinnedRevision: pinnedDesignRevision,
            createdAt: new Date().toISOString(),
            ...(scope?.id ? { scopeId: scope.id, scopeName: scope.name } : {}),
          })
        ),
      },
    });
    const extras = (pinnedState.workscopes ?? []).filter((s) => s.id !== scope?.id && !s.all);
    const extraCreated: typeof primary[] = [];
    for (const extra of extras) {
      const extraState = { ...pinnedState, activeWorkscopeId: extra.id };
      extraCreated.push(
        await tx.workOrder.create({
          data: {
            orgId,
            designId: pd.designId,
            notes: extra.name,
            pinnedDesignRevision,
            productionDesignId: pd.id,
            artifacts: JSON.stringify(
              upsertFactoryHandoffMeta([], {
                cutlistHash: hashDesignCutlist(extraState),
                pinnedRevision: pinnedDesignRevision,
                createdAt: new Date().toISOString(),
                scopeId: extra.id,
                scopeName: extra.name,
              })
            ),
          },
        })
      );
    }
    return { primary, extras: extraCreated };
  });

  await audit.record({
    orgId,
    actorId,
    action: 'productionDesign.verifyPublish',
    subjectType: 'ProductionDesign',
    subjectId: pd.id,
    meta: { workOrderId: wo.id, designId: pd.designId, pinnedDesignRevision, forced: !!force },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'workOrder.create',
    subjectType: 'WorkOrder',
    subjectId: wo.id,
    meta: { coverage, flaggedCount, publishBlockedCount, forced: !!force, source: 'productionDesign.verifyPublish' },
  });
  void scheduleWebhookDeliveries(orgId, 'work_order.updated', {
    workOrderId: wo.id,
    designId: wo.designId,
    state: wo.state,
    kind: 'created',
    productionDesignId: pd.id,
  });
  void recordMesUsage({
    orgId,
    kind: 'wo.created',
    subjectId: wo.id,
    meta: {
      designId: wo.designId,
      productionDesignId: pd.id,
      billing: 'per_wo',
      source: 'productionDesign.verifyPublish',
    },
  });
  logOpsEvent('work_order', 'created', {
    orgId,
    workOrderId: wo.id,
    designId: wo.designId,
    pinnedDesignRevision,
    source: 'productionDesign.verifyPublish',
  });

  return {
    workOrder: wo,
    workOrders: [wo, ...extraWos].map(workOrderListItem),
    coverage,
    flaggedCount,
    publishBlockedCount,
    productionDesignId: pd.id,
  };
}
