/**
 * WS-P2-20 — MES usage / billing service.
 *
 * Single entry point producers call when something billable happens on the
 * shop floor (a WO transition, a CNC bundle attached, a render job that
 * finished, a panel marked cut). Persists a row to {@link MesUsageRecord}
 * and fires a `mes.usage.recorded` webhook so external billing systems
 * can do their own rollups.
 *
 * Failures are logged but never thrown back to the caller — this keeps
 * the producing request (transition, render finalisation, …) atomic.
 */
import { prisma } from '../db.js';
import { logOpsEvent, logOpsWarn } from './observability.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';

export type MesUsageKind =
  | 'wo.transition'
  | 'wo.created'
  | 'cnc.bundle'
  | 'render.done'
  | 'render.failed'
  | 'panel.cut'
  | 'label.scan'
  | 'queue.claimed'
  | 'queue.completed'
  | 'other';

export interface MesUsageInput {
  orgId: string;
  kind: MesUsageKind;
  subjectId?: string;
  quantity?: number;
  unitCost?: number;
  meta?: Record<string, unknown>;
}

/**
 * Persist a usage row and emit `mes.usage.recorded`. Returns the created
 * row id (or `null` on failure — never throws).
 */
export async function recordMesUsage(input: MesUsageInput): Promise<string | null> {
  try {
    const row = await prisma.mesUsageRecord.create({
      data: {
        orgId: input.orgId,
        kind: input.kind,
        subjectId: input.subjectId ?? null,
        quantity: input.quantity ?? 1,
        unitCost: input.unitCost ?? null,
        meta: input.meta ? JSON.stringify(input.meta) : null,
      },
    });
    logOpsEvent('mes_usage', 'recorded', {
      orgId: input.orgId,
      kind: input.kind,
      subjectId: input.subjectId,
      quantity: row.quantity,
    });
    void scheduleWebhookDeliveries(input.orgId, 'mes.usage.recorded', {
      id: row.id,
      kind: row.kind,
      subjectId: row.subjectId,
      quantity: row.quantity,
      unitCost: row.unitCost,
      recordedAt: row.recordedAt.toISOString(),
      meta: input.meta,
    });
    return row.id;
  } catch (err) {
    logOpsWarn('mes_usage', 'record_failed', {
      orgId: input.orgId,
      kind: input.kind,
      error: (err as Error).message,
    });
    return null;
  }
}
