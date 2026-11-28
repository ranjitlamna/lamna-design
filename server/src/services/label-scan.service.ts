import { prisma } from '../db.js';
import { buildProductionPackageFromState } from './production-cutlist.service.js';
import { stationPieces, stationProgress, stationMarkTarget } from './station-pieces.js';
import { listPanelKeysByKind, markPanelStage } from './panel-cut.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import { resolveWorkOrderLookup } from './label-scan-resolve.js';
import { issuedStockName, readFactoryHandoffMeta, nextStateAfterAllScanned, retiredLabelDisposition, scanTypeToMesKind } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';

export interface LabelScanEventData {
  scanId?: string;
  factoryJobId?: string;
  workOrderId?: string;
  designId?: string;
  lamnaPlusProjectId?: string;
  panelIdentifier?: string;
  panelKey?: string;
  panelUuid?: string;
  panelName?: string;
  dimension?: string;
  material?: string;
  scanType?: string;
  clientRevision?: number;
}

export interface LabelScanResult {
  handled: boolean;
  workOrderId?: string;
  panelKey?: string;
  alreadyCut?: boolean;
  woAdvanced?: boolean;
  reason?: string;
  disposition?: string;
}

async function loadPinnedState(
  designId: string,
  pinnedRevision: number | null
): Promise<DesignState | null> {
  if (pinnedRevision == null) return null;
  const ver = await prisma.designVersion.findUnique({
    where: { designId_revision: { designId, revision: pinnedRevision } },
    select: { state: true },
  });
  if (!ver) return null;
  return JSON.parse(ver.state) as DesignState;
}

async function scanAlreadyProcessed(orgId: string, scanId: string): Promise<boolean> {
  const row = await prisma.mesUsageRecord.findFirst({
    where: { orgId, kind: 'label.scan', subjectId: scanId },
    select: { id: true },
  });
  return !!row;
}

/** Plus `label.scan` webhook → MES panel cut + optional WO transition (B2.3). */
export async function handleLabelScanEvent(
  orgId: string,
  data: LabelScanEventData
): Promise<LabelScanResult> {
  const scanId = data.scanId?.trim();
  if (scanId && await scanAlreadyProcessed(orgId, scanId)) return { handled: true, reason: 'duplicate_scan' };
  const lookup = resolveWorkOrderLookup(data);
  const where = 'workOrderId' in lookup ? { id: lookup.workOrderId } : 'factoryJobId' in lookup ? { factoryJobId: lookup.factoryJobId }
    : 'designId' in lookup ? { designId: lookup.designId } : 'lamnaPlusProjectId' in lookup ? { design: { lamnaPlusProjectId: lookup.lamnaPlusProjectId } } : null;
  if (!where) return { handled: false, reason: 'work_order_not_found' };
  const baseWhere = { ...where, orgId, ...(data.designId && { designId: data.designId }) };
  const orders = await prisma.workOrder.findMany({ where: { ...baseWhere, ...(data.clientRevision != null && { pinnedDesignRevision: data.clientRevision }) } });
  if (!orders.length && data.clientRevision != null) {
    const issued = await prisma.workOrder.findMany({ where: baseWhere, select: { pinnedDesignRevision: true } });
    const revisions = issued.flatMap(order => order.pinnedDesignRevision == null ? [] : [order.pinnedDesignRevision]);
    if (revisions.length) return { handled: false, reason: 'retired_label', disposition: retiredLabelDisposition(data.clientRevision, revisions) };
  }
  if (!orders.length) return { handled: false, reason: 'work_order_not_found' };
  const matches = [];
  for (const order of orders) {
    const pinned = await loadPinnedState(order.designId, order.pinnedDesignRevision);
    if (!pinned) continue;
    const scope = readFactoryHandoffMeta(order.artifacts)?.scopeId ?? pinned.activeWorkscopeId;
    if (scope && !pinned.workscopes?.some(candidate => candidate.id === scope)) continue;
    const pieces = stationPieces(buildProductionPackageFromState({ ...pinned, activeWorkscopeId: scope }, undefined, true).rows);
    const id = data.panelIdentifier?.trim();
    const exact = pieces.find(p => p.copyId === id);
    const dimension = data.dimension?.replace(/\s/g, '').replace(/×/g, 'x');
    const compatible = (p: typeof pieces[number]) => (!dimension || dimension === [p.row.length,p.row.width,p.row.thick].join('x')) &&
      (!data.material || data.material === issuedStockName(p.row) || data.material === p.row.material) &&
      (!data.panelName || data.panelName === p.row.panel);
    let key = exact && compatible(exact) ? exact.copyId : undefined;
    if (!exact && !id && !data.panelUuid && data.panelKey) key = data.panelKey;
    if (!exact && !key && !id?.includes('|')) {
      const candidates = pieces.filter(p => compatible(p) && (id === p.row.panel || id === p.copyId.slice(p.copyId.lastIndexOf('|') + 1) ||
        ((!id || id === data.panelUuid) && (data.panelKey === p.rowKey || data.panelName === p.row.panel))));
      if (candidates.length === 1) key = candidates[0]!.copyId;
    }
    const target = key && stationMarkTarget(pieces, key);
    if (key && target) matches.push({ wo: order, pieces, panelKey: key, target });
  }
  if (matches.length !== 1) return { handled: false, reason: matches.length ? 'ambiguous_work_order' : 'panel_not_found' };
  const { wo, pieces, panelKey, target } = matches[0]!;
  const mesKind = scanTypeToMesKind(data.scanType);
  if (!mesKind) {
    return { handled: true, workOrderId: wo.id, reason: 'onsite_scan' };
  }

  const cutResult = await markPanelStage({
    orgId,
    workOrderId: wo.id,
    panelKey,
    kind: mesKind,
    ...target,
  });

  let woAdvanced = false;

  const scannedKeys = await listPanelKeysByKind(orgId, wo.id, mesKind);
  const next = nextStateAfterAllScanned(wo.state, mesKind);
  if (next && pieces.length && !stationProgress(pieces, scannedKeys).missing.length) {
    const changed = await prisma.workOrder.updateMany({
      where: { id: wo.id, state: wo.state },
      data: { state: next },
    });
    woAdvanced = changed.count > 0;
    if (woAdvanced) await recordMesUsage({
      orgId,
      kind: 'wo.transition',
      subjectId: wo.id,
      meta: { from: wo.state, to: next, trigger: `label.scan.all_${mesKind}` },
    });
  }

  if (scanId) {
    const receipt = await recordMesUsage({ orgId, kind: 'label.scan', subjectId: scanId, idempotencyKey: scanId,
      meta: { workOrderId: wo.id, panelKey, factoryJobId: data.factoryJobId } });
    if (!receipt) throw new Error('Could not save label scan receipt.');
  }
  return {
    handled: true,
    workOrderId: wo.id,
    panelKey,
    alreadyCut: cutResult.already,
    woAdvanced,
  };
}
