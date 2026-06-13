import { prisma } from '../db.js';
import { logger } from '../logger.js';
import { evaluateRulesForDesign } from './mfg-workorder-eval.service.js';
import { listCutPanelKeys, markPanelCut, panelRowKey } from './panel-cut.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import type { DesignState } from '@lamna/types';

export interface LabelScanEventData {
  scanId?: string;
  factoryJobId?: string;
  workOrderId?: string;
  designId?: string;
  panelIdentifier?: string;
  panelKey?: string;
  panelUuid?: string;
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

function resolvePanelKeyFromIdentifier(
  identifier: string,
  enriched: ReturnType<typeof evaluateRulesForDesign>['enriched']
): string | null {
  const direct = enriched.find((r) => panelRowKey(r) === identifier);
  if (direct) return panelRowKey(direct);
  const byPanelName = enriched.find((r) => r.panel === identifier);
  if (byPanelName) return panelRowKey(byPanelName);
  return null;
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

  let wo =
    data.workOrderId != null
      ? await prisma.workOrder.findFirst({ where: { id: data.workOrderId, orgId } })
      : null;

  if (!wo && data.factoryJobId) {
    wo = await prisma.workOrder.findFirst({
      where: { orgId, factoryJobId: data.factoryJobId },
    });
  }

  if (!wo && data.designId) {
    wo = await prisma.workOrder.findFirst({
      where: { orgId, designId: data.designId },
      orderBy: { updatedAt: 'desc' },
    });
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
  let panelKey = data.panelKey?.trim() ?? '';
  if (!panelKey && data.panelIdentifier) {
    panelKey = resolvePanelKeyFromIdentifier(data.panelIdentifier, evalResult.enriched) ?? '';
  }
  if (!panelKey) {
    logger.warn({ workOrderId: wo.id, data }, 'label.scan: panel key unresolved');
    return { handled: false, workOrderId: wo.id, reason: 'panel_not_found' };
  }

  const row = evalResult.enriched.find((r) => panelRowKey(r) === panelKey);
  if (!row) {
    logger.warn({ workOrderId: wo.id, panelKey }, 'label.scan: panel not on WO cutlist');
    return { handled: false, workOrderId: wo.id, panelKey, reason: 'panel_not_on_cutlist' };
  }

  const cutResult = await markPanelCut({
    orgId,
    workOrderId: wo.id,
    panelKey,
    panel: row.panel,
    quantity: row.copies,
  });

  let woAdvanced = false;
  const totalPanels = evalResult.enriched.length;
  const cutKeys = await listCutPanelKeys(orgId, wo.id);
  if (totalPanels > 0 && cutKeys.length >= totalPanels && wo.state === 'cutting') {
    await prisma.workOrder.update({
      where: { id: wo.id },
      data: { state: 'edging' },
    });
    woAdvanced = true;
    await recordMesUsage({
      orgId,
      kind: 'wo.transition',
      subjectId: wo.id,
      meta: { from: 'cutting', to: 'edging', trigger: 'label.scan.all_cut' },
    });
  }

  return {
    handled: true,
    workOrderId: wo.id,
    panelKey,
    alreadyCut: cutResult.alreadyCut,
    woAdvanced,
  };
}
