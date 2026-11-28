import { hardwareSheetByteProblems } from './hardware-sheet-bytes.js';
import { env } from '../config/env.js';
import type { DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, Conflict, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import { evaluateRulesForDesign } from './mfg-workorder-eval.service.js';
import { logOpsEvent } from './observability.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import { hashDesignCutlist } from './cutlist-hash.js';
import { parseArtifactArray, readFactoryHandoffMeta, resolveActiveWorkscope, upsertFactoryHandoffMeta } from '@lamna/parametric';
import { shouldRepublishExistingWo } from './production-design-republish.js';
import { withFactoryReleaseLock } from './factory-release-lock.js';
import { resolveWorkscopeRooms, firstDrawingGeometryIssue, roomIssueConflicts } from '@lamna/parametric';

export type ProductionDesignMode = 'shared' | 'cloned';

export async function upsertPendingProductionDesign(
  orgId: string,
  actorId: string,
  designId: string,
  opts: { mode: ProductionDesignMode; designRevision?: number }
): Promise<{ productionDesignId: string; created: boolean }> {
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId },
    select: { id: true, currentVersionId: true, currentVersion: { select: { revision: true } } },
  });
  if (!design) throw NotFound('Design not found');
  if (!design.currentVersionId) throw BadRequest('Design has no saved revision to pin for production');
  if (opts.designRevision !== undefined && design.currentVersion?.revision !== opts.designRevision) {
    throw Conflict('The design changed before handoff. Review the latest dimensions and publish again.');
  }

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
  opts?: { force?: boolean; workOrderId?: string; expectedRevision?: number }
) {
  const review = await prisma.productionDesign.findFirst({ where: { id: productionDesignId, orgId }, select: { designId: true } });
  if (!review) throw NotFound('Production design not found');
  return withFactoryReleaseLock(orgId + ':' + review.designId,
    () => verifyLockedProductionDesign(orgId, actorId, productionDesignId, opts));
}

async function verifyLockedProductionDesign(
  orgId: string, actorId: string, productionDesignId: string,
  opts?: { force?: boolean; workOrderId?: string; expectedRevision?: number }
) {
  const pd = await prisma.productionDesign.findFirst({
    where: { id: productionDesignId, orgId },
    include: {
      version: true,
      design: { include: { currentVersion: true } },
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
  const version = republish ? pd.design.currentVersion ?? pd.version : pd.version;
  const pinnedDesignRevision = version.revision;
  if (opts?.expectedRevision !== undefined && opts.expectedRevision !== pinnedDesignRevision) {
    throw Conflict('The revision has changed since this review was opened. Refresh and check the issue before publishing.');
  }
  const existing = republish && opts?.workOrderId ? await prisma.workOrder.findFirst({
    where: { id: opts.workOrderId, orgId },
  }) : null;
  if (republish && (!existing || (existing.id !== pd.workOrderId && existing.productionDesignId !== pd.id))) {
    throw BadRequest('Work order is not linked to this production design');
  }
  if (existing?.factoryJobId && existing.pinnedDesignRevision !== pinnedDesignRevision) {
    throw Conflict('This work order already has a factory issue. Release the new revision as a separate order.');
  }
  const existingMeta = existing ? readFactoryHandoffMeta(existing.artifacts) : null;
  const state = JSON.parse(version.state) as DesignState;
  if (existingMeta?.scopeId) state.activeWorkscopeId = existingMeta.scopeId;
  const scope = resolveActiveWorkscope(state);
  if (state.activeWorkscopeId && !scope) throw BadRequest('The selected workscope is missing from the saved design revision.');
  const scopes = [scope, ...(!existing ? (state.workscopes ?? []).filter(item => item.id !== scope?.id && !item.all) : [])];
  for (const item of scopes) {
    const scopedState = { ...state, activeWorkscopeId: item?.id };
    const rooms = resolveWorkscopeRooms(scopedState);
    const issue = firstDrawingGeometryIssue(rooms) ?? rooms.flatMap(roomIssueConflicts)[0] ?? hardwareSheetByteProblems({ rooms }, env.UPLOAD_DIR)[0];
    if (issue) throw BadRequest(issue);
    if (item !== scope) {
      const review = evaluateRulesForDesign(scopedState);
      const blocked = review.publishBlocked[0] ?? (!force ? review.flagged[0] : undefined);
      if (blocked) throw BadRequest(item?.name + ': ' + blocked.panel + ' requires manufacturing review');
    }
  }
  const { coverage, flagged, publishBlocked } = evaluateRulesForDesign(state);
  const flaggedCount = flagged.length;
  const publishBlockedCount = publishBlocked.length;
  if (publishBlockedCount > 0) {
    const sample = publishBlocked.slice(0, 3).map(row =>
      row.panel + ': ' + (row.publishBlockReasons ?? []).join('; ')
    ).join(' · ');
    throw BadRequest('Design has ' + publishBlockedCount + ' panel(s) blocked by manufacturing rules: ' + sample);
  }
  if (flaggedCount > 0 && !force) {
    throw BadRequest('Design has ' + flaggedCount + ' panel(s) flagged for production review. Resolve them or pass force=true.');
  }
  if (existing) {
    const hash = hashDesignCutlist(state);
    const wo = await prisma.$transaction(async (tx) => {
      await tx.productionDesign.update({
        where: { id: pd.id },
        data: {
          designVersionId: version.id,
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
          artifacts: existing.factoryJobId ? existing.artifacts : JSON.stringify(
            upsertFactoryHandoffMeta(parseArtifactArray(existing.artifacts), {
              ...(existingMeta ?? {}),
              ...(!existing.factoryJobId && { steps: { cutlist: false, labels: false, layout: false } }),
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

  const { orders, primaryCreated } = await prisma.$transaction(async (tx) => {
    const orders = [];
    let primaryCreated = false;
    for (const [index, item] of scopes.entries()) {
      const releaseKey = [orgId, pd.designId, pinnedDesignRevision, item?.id ?? 'all'].join(':');
      const issued = await tx.workOrder.findUnique({ where: { releaseKey } });
      if (issued) {
        if (issued.pinnedDesignRevision !== pinnedDesignRevision) {
          throw Conflict('Production moved this order to a different revision. Review its disposition before verifying.');
        }
        if (issued.productionDesignId && issued.productionDesignId !== pd.id) {
          throw Conflict('This factory order is already linked to another production review.');
        }
        orders.push(await tx.workOrder.update({ where: { id: issued.id }, data: { productionDesignId: pd.id } }));
        continue;
      }
      const scopedState = { ...state, activeWorkscopeId: item?.id };
      const artifacts = upsertFactoryHandoffMeta([], {
        steps: { cutlist: false, labels: false, layout: false },
        cutlistHash: hashDesignCutlist(scopedState), pinnedRevision: pinnedDesignRevision,
        createdAt: new Date().toISOString(), ...(item ? { scopeId: item.id, scopeName: item.name } : {}),
      });
      orders.push(await tx.workOrder.create({ data: {
        orgId, designId: pd.designId, pinnedDesignRevision, productionDesignId: pd.id,
        notes: index === 0 ? null : item?.name, artifacts: JSON.stringify(artifacts),
      } }));
      if (index === 0) primaryCreated = true;
    }
    await tx.productionDesign.update({ where: { id: pd.id }, data: {
      workOrderId: orders[0]!.id, status: 'verified', verifiedAt: new Date(), verifiedByUserId: actorId,
    } });
    return { orders, primaryCreated };
  });
  const wo = orders[0]!;

  await audit.record({
    orgId,
    actorId,
    action: 'productionDesign.verifyPublish',
    subjectType: 'ProductionDesign',
    subjectId: pd.id,
    meta: { workOrderId: wo.id, designId: pd.designId, pinnedDesignRevision, forced: !!force },
  });
  if (primaryCreated) {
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
  }

  return {
    workOrder: wo,
    workOrders: orders.map(workOrderListItem),
    coverage,
    flaggedCount,
    publishBlockedCount,
    productionDesignId: pd.id,
  };
}
