/**
 * Per-panel cut acknowledgment for shop-floor MES (Phase 2.5).
 *
 * Cut status is derived from `MesUsageRecord` rows (`kind: panel.cut`) rather
 * than a separate table — keeps billing and shop-floor state in one ledger.
 */
import { prisma } from '../db.js';
import { recordMesUsage } from './mes-usage.service.js';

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

/** Panel keys marked cut on this work order (most recent first). */
export async function listCutPanelKeys(orgId: string, workOrderId: string): Promise<string[]> {
  const rows = await prisma.mesUsageRecord.findMany({
    where: { orgId, kind: 'panel.cut', subjectId: workOrderId },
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

export interface MarkPanelCutInput {
  orgId: string;
  workOrderId: string;
  panelKey: string;
  panel?: string;
  actorId?: string;
  /** When set, bill this many panel units (defaults to 1). */
  quantity?: number;
}

export interface MarkPanelCutResult {
  panelKey: string;
  alreadyCut: boolean;
  mesUsageId: string | null;
  cutPanelKeys: string[];
}

/** Idempotent per panelKey — returns `alreadyCut: true` without a new ledger row. */
export async function markPanelCut(input: MarkPanelCutInput): Promise<MarkPanelCutResult> {
  const existing = await listCutPanelKeys(input.orgId, input.workOrderId);
  if (existing.includes(input.panelKey)) {
    return {
      panelKey: input.panelKey,
      alreadyCut: true,
      mesUsageId: null,
      cutPanelKeys: existing,
    };
  }

  const mesUsageId = await recordMesUsage({
    orgId: input.orgId,
    kind: 'panel.cut',
    subjectId: input.workOrderId,
    quantity: input.quantity ?? 1,
    meta: {
      panelKey: input.panelKey,
      panel: input.panel,
      actorId: input.actorId,
    },
  });

  const cutPanelKeys = [...existing, input.panelKey];
  return {
    panelKey: input.panelKey,
    alreadyCut: false,
    mesUsageId,
    cutPanelKeys,
  };
}
