import { prisma } from '../db.js';
import { NotFound } from '../errors.js';
import { withFactoryReleaseLock } from './factory-release-lock.js';
import * as notifications from './notifications.service.js';
import { upsertPendingProductionDesign, type ProductionDesignMode } from './production-design.service.js';

export interface SendToProductionResult {
  /** New ProductionDesign row vs refreshed pending pin to latest revision. */
  created: boolean;
  productionDesignId: string;
  /** True when an existing pending row was updated to pin the latest version. */
  refreshed: boolean;
}

/**
 * Designer → Production handoff (BI-P2): upsert a pending {@link ProductionDesign}
 * pinned to the current design version, then fan out `design.handoff`.
 * Work orders are created later via `POST /production-designs/:id/verify-publish`.
 */
export async function sendDesignToProduction(
  orgId: string,
  actorId: string,
  designId: string,
  opts: { mode: ProductionDesignMode; designRevision?: number }
): Promise<SendToProductionResult> {
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId },
    select: { id: true, name: true },
  });
  if (!design) throw NotFound('Design not found');

  const { productionDesignId, created } = await withFactoryReleaseLock(orgId + ':' + designId,
    () => upsertPendingProductionDesign(orgId, actorId, designId, opts));

  await notifications.notifyOrg({
    orgId,
    kind: 'design.handoff',
    title: `Design “${design.name}” sent to Production`,
    body: created
      ? 'A production design review was queued (pinned snapshot).'
      : 'Pending production design updated to the latest saved revision.',
    href: '/production',
    meta: { designId, productionDesignId, created },
  });

  return {
    created,
    productionDesignId,
    refreshed: !created,
  };
}
