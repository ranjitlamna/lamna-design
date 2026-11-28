import { withFactoryReleaseLock } from './factory-release-lock.js';
/**
 * Per-panel shop-floor acknowledgment for MES (cut / drill / qc / pack).
 * Status is derived from `MesUsageRecord` rows rather than a separate table.
 */
import { prisma } from '../db.js';
import { recordMesUsage } from './mes-usage.service.js';
import type { PanelMesKind } from '@lamna/parametric';

export function panelRowKey(r: {
  panel: string;
  length: number;
  width: number;
  thick: number;
  material: string;
}): string {
  return `${r.panel}|${r.length}|${r.width}|${r.thick}|${r.material}`;
}

function parseMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function listPanelKeysByKind(
  orgId: string,
  workOrderId: string,
  kind: PanelMesKind
): Promise<string[]> {
  const rows = await prisma.mesUsageRecord.findMany({
    where: { orgId, kind, subjectId: workOrderId },
    orderBy: { recordedAt: 'desc' },
    select: { meta: true },
  });
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const meta = parseMeta(row.meta);
    const key = typeof meta.panelKey === 'string' ? meta.panelKey : '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/** Panel keys marked cut on this work order (most recent first). */
export async function listCutPanelKeys(orgId: string, workOrderId: string): Promise<string[]> {
  return listPanelKeysByKind(orgId, workOrderId, 'panel.cut');
}

export interface MarkPanelStageInput {
  orgId: string;
  workOrderId: string;
  panelKey: string;
  kind: PanelMesKind;
  panel?: string;
  actorId?: string;
  quantity?: number;
  batchKey?: string;
  copyKeys?: string[];
}

export interface MarkPanelStageResult {
  panelKey: string;
  kind: PanelMesKind;
  already: boolean;
  mesUsageId: string | null;
  keys: string[];
}

export async function markPanelStage(input: MarkPanelStageInput): Promise<MarkPanelStageResult> {
  return withFactoryReleaseLock(JSON.stringify(['mes-stage', input.orgId, input.workOrderId, input.kind]), async () => {
    const existing = await listPanelKeysByKind(input.orgId, input.workOrderId, input.kind);
    const keys = new Set(existing);
    const remaining = input.copyKeys?.filter(key => !keys.has(key)).length ?? input.quantity ?? 1;
    if (!remaining || keys.has(input.panelKey) || (input.batchKey && keys.has(input.batchKey))) {
      return { panelKey: input.panelKey, kind: input.kind, already: true, mesUsageId: null, keys: existing };
    }
    const mesUsageId = await recordMesUsage({
      orgId: input.orgId, kind: input.kind, subjectId: input.workOrderId, quantity: remaining,
      meta: { panelKey: input.panelKey, panel: input.panel, actorId: input.actorId },
    });
    if (!mesUsageId) throw new Error('The panel acknowledgement could not be saved. Retry this operation.');
    return { panelKey: input.panelKey, kind: input.kind, already: false, mesUsageId, keys: [...existing, input.panelKey] };
  });
}

export interface MarkPanelCutInput {
  orgId: string;
  workOrderId: string;
  panelKey: string;
  panel?: string;
  actorId?: string;
  quantity?: number;
  batchKey?: string;
  copyKeys?: string[];
}

export interface MarkPanelCutResult {
  panelKey: string;
  alreadyCut: boolean;
  mesUsageId: string | null;
  cutPanelKeys: string[];
}

/** Idempotent per panelKey — returns `alreadyCut: true` without a new ledger row. */
export async function markPanelCut(input: MarkPanelCutInput): Promise<MarkPanelCutResult> {
  const result = await markPanelStage({ ...input, kind: 'panel.cut' });
  return {
    panelKey: result.panelKey,
    alreadyCut: result.already,
    mesUsageId: result.mesUsageId,
    cutPanelKeys: result.keys,
  };
}
