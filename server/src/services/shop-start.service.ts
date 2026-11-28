import { canTransition, readFactoryHandoffMeta, readIssueEnvelope, parseArtifactArray } from '@lamna/parametric';
import { prisma } from '../db.js';
import { recordMesUsage } from './mes-usage.service.js';

/**
 * Plus `jobwork.status` of cutting / shop_start / started.
 * A layout receipt leaves the order draft. Cutting starts only here,
 * and only after that layout step is stored (or a legacy pin with no step record).
 */
export async function startShopCutting(orgId: string, factoryJobId: string): Promise<boolean> {
  const wo = await prisma.workOrder.findFirst({ where: { orgId, factoryJobId } });
  if (!wo) return false;
  if(wo.releaseKey && readIssueEnvelope(parseArtifactArray(wo.artifacts))?.receipt!=='accepted') return false;
  if (wo.state === 'cutting') return true;
  if (wo.state !== 'draft' || !canTransition(wo.state, 'cutting')) return false;
  const meta = readFactoryHandoffMeta(wo.artifacts);
  if (!meta) return false;
  if (meta.steps && meta.steps.layout !== true) return false;
  await prisma.workOrder.update({
    where: { id: wo.id },
    data: { state: 'cutting' },
  });
  await recordMesUsage({
    orgId,
    kind: 'wo.transition',
    subjectId: wo.id,
    meta: { from: 'draft', to: 'cutting', trigger: 'jobwork.status' },
  });
  return true;
}
