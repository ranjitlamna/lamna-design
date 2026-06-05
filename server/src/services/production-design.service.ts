import type { DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import { evaluateRulesForDesign } from './mfg-workorder-eval.service.js';
import { logOpsEvent } from './observability.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';
import { recordMesUsage } from './mes-usage.service.js';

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
      workOrder: { select: { id: true, state: true } },
    },
  });

  return rows.map((r) => {
    const liveRev = r.design.currentVersion?.revision ?? null;
    const pinnedRev = r.version.revision;
    const drift = liveRev != null && pinnedRev < liveRev;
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
  opts?: { force?: boolean }
) {
  const pd = await prisma.productionDesign.findFirst({
    where: { id: productionDesignId, orgId },
    include: {
      version: true,
      design: { include: { currentVersion: { select: { id: true, revision: true } } } },
    },
  });
  if (!pd) throw NotFound('Production design not found');
  if (pd.status !== 'pending') throw BadRequest('This production design is not awaiting verification');
  if (pd.workOrderId) throw BadRequest('Work order already linked; refresh the page');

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

  const pinnedDesignRevision = pd.version.revision;

  const wo = await prisma.$transaction(async (tx) => {
    const created = await tx.workOrder.create({
      data: {
        orgId,
        designId: pd.designId,
        notes: null,
        pinnedDesignRevision,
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
    return created;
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
    coverage,
    flaggedCount,
    publishBlockedCount,
    productionDesignId: pd.id,
  };
}
