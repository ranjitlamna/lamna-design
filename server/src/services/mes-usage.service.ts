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
import { createHash } from 'node:crypto';
import { logOpsEvent, logOpsWarn } from './observability.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';

export type MesUsageKind =
  | 'wo.transition'
  | 'wo.created'
  | 'cnc.bundle'
  | 'render.done'
  | 'render.failed'
  | 'panel.cut'
  | 'panel.drill'
  | 'panel.qc'
  | 'panel.pack'
  | 'label.scan'
  | 'queue.claimed'
  | 'queue.completed'
  | 'other';

export interface MesUsageInput {
  idempotencyKey?: string;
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
  const id = input.idempotencyKey && createHash('sha256').update(JSON.stringify([
    input.orgId, input.kind, input.idempotencyKey,
  ])).digest('hex');
  try {
    const recordedAt = new Date();
    const data = {
      recordedAt,
      orgId: input.orgId, kind: input.kind, subjectId: input.subjectId ?? null,
      quantity: input.quantity ?? 1, unitCost: input.unitCost ?? null,
      meta: input.meta ? JSON.stringify(input.meta) : null,
    };
    let receiptId: string;
    if (id) {
      const written = await prisma.mesUsageRecord.createMany({ data: [{ ...data, id }], skipDuplicates: true });
      if (!written.count) return id;
      receiptId = id;
    } else {
      receiptId = (await prisma.mesUsageRecord.create({ data })).id;
    }
    logOpsEvent('mes_usage', 'recorded', {
      orgId: input.orgId,
      kind: input.kind,
      subjectId: input.subjectId,
      quantity: data.quantity,
    });
    void scheduleWebhookDeliveries(input.orgId, 'mes.usage.recorded', {
      id: receiptId,
      kind: data.kind,
      subjectId: data.subjectId,
      quantity: data.quantity,
      unitCost: data.unitCost,
      recordedAt: recordedAt.toISOString(),
      meta: input.meta,
    });
    return receiptId;
  } catch (err) {
    logOpsWarn('mes_usage', 'record_failed', {
      orgId: input.orgId,
      kind: input.kind,
      error: (err as Error).message,
    });
    return null;
  }
}
