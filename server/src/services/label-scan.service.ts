import { prisma } from '../db.js';
import { logger } from '../logger.js';
import { evaluateRulesForDesign } from './mfg-workorder-eval.service.js';
import { listPanelKeysByKind, markPanelStage, panelRowKey } from './panel-cut.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import { resolvePanelKeyFromScan, resolveWorkOrderLookup } from './label-scan-resolve.js';
import { nextStateAfterAllScanned, scanTypeToMesKind } from '@lamna/parametric';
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
}

export interface LabelScanResult {
  handled: boolean;
  workOrderId?: string;
  panelKey?: string;
  alreadyCut?: boolean;
  woAdvanced?: boolean;
  reason?: string;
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
  if (scanId) {
    if (await scanAlreadyProcessed(orgId, scanId)) {
      return { handled: true, reason: 'duplicate_scan' };
    }
    await recordMesUsage({
      orgId,
      kind: 'label.scan',
      subjectId: scanId,
      meta: { factoryJobId: data.factoryJobId, panelIdentifier: data.panelIdentifier },
    });
  }

  const lookup = resolveWorkOrderLookup(data);
  let wo = null;
  if ('workOrderId' in lookup && lookup.workOrderId) {
    wo = await prisma.workOrder.findFirst({ where: { id: lookup.workOrderId, orgId } });
  } else if ('factoryJobId' in lookup && lookup.factoryJobId) {
    wo = await prisma.workOrder.findFirst({
      where: { orgId, factoryJobId: lookup.factoryJobId },
    });
  } else if ('designId' in lookup && lookup.designId) {
    wo = await prisma.workOrder.findFirst({
      where: { orgId, designId: lookup.designId },
      orderBy: { updatedAt: 'desc' },
    });
  } else if ('lamnaPlusProjectId' in lookup && lookup.lamnaPlusProjectId) {
    const designs = await prisma.design.findMany({
      where: { orgId, lamnaPlusProjectId: lookup.lamnaPlusProjectId },
      select: { id: true },
    });
    if (designs.length) {
      wo = await prisma.workOrder.findFirst({
        where: { orgId, designId: { in: designs.map((d) => d.id) } },
        orderBy: { updatedAt: 'desc' },
      });
    }
  }

  if (!wo) {
    logger.warn({ orgId, data }, 'label.scan: no work order resolved');
    return { handled: false, reason: 'work_order_not_found' };
  }

  const pinnedState = await loadPinnedState(wo.designId, wo.pinnedDesignRevision);
  if (!pinnedState) {
    logger.warn({ workOrderId: wo.id }, 'label.scan: no pinned design snapshot');
    return { handled: false, workOrderId: wo.id, reason: 'no_pinned_state' };
  }

  const evalResult = evaluateRulesForDesign(pinnedState);
  const panelKey =
    resolvePanelKeyFromScan(
      {
        panelKey: data.panelKey,
        panelIdentifier: data.panelIdentifier,
        panelUuid: data.panelUuid,
        panelName: data.panelName,
        dimension: data.dimension,
        material: data.material,
      },
      evalResult.enriched
    ) ?? '';
  if (!panelKey) {
    logger.warn({ workOrderId: wo.id, data }, 'label.scan: panel key unresolved');
    return { handled: false, workOrderId: wo.id, reason: 'panel_not_found' };
  }

  const row = evalResult.enriched.find((r) => panelRowKey(r) === panelKey);
  if (!row) {
    logger.warn({ workOrderId: wo.id, panelKey }, 'label.scan: panel not on WO cutlist');
    return { handled: false, workOrderId: wo.id, panelKey, reason: 'panel_not_on_cutlist' };
  }

  const mesKind = scanTypeToMesKind(data.scanType);
  if (!mesKind) {
    return { handled: true, workOrderId: wo.id, reason: 'onsite_scan' };
  }

  const cutResult = await markPanelStage({
    orgId,
    workOrderId: wo.id,
    panelKey,
    kind: mesKind,
    panel: row.panel,
    quantity: row.copies,
  });

  let woAdvanced = false;
  const totalPanels = evalResult.enriched.length;
  const scannedKeys = await listPanelKeysByKind(orgId, wo.id, mesKind);
  const next = nextStateAfterAllScanned(wo.state, mesKind);
  if (next && totalPanels > 0 && scannedKeys.length >= totalPanels) {
    await prisma.workOrder.update({
      where: { id: wo.id },
      data: { state: next },
    });
    woAdvanced = true;
    await recordMesUsage({
      orgId,
      kind: 'wo.transition',
      subjectId: wo.id,
      meta: { from: wo.state, to: next, trigger: `label.scan.all_${mesKind}` },
    });
  }

  return {
    handled: true,
    workOrderId: wo.id,
    panelKey,
    alreadyCut: cutResult.already,
    woAdvanced,
  };
}
