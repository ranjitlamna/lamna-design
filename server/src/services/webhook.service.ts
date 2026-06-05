import { createHmac, randomBytes } from 'node:crypto';

export const WEBHOOK_EVENT_IDS = [
  'work_order.updated',
  'quote.saved',
  /** Fired when a new quote revision is saved (BI-W6) — use for CRM hand-off. */
  'quote.revision.sent',
  'design.updated',
  /** T-W10a — `PATCH /designs/:id/pipeline-stage` */
  'design.stage.changed',
  /** Render queue finalization events. */
  'render.done',
  'render.failed',
  /** WS-P2-20 — fired by `recordMesUsage()` per billable shop-floor event. */
  'mes.usage.recorded',
] as const;

export type WebhookEventId = (typeof WEBHOOK_EVENT_IDS)[number];

export function generateWebhookSecret(): string {
  return randomBytes(32).toString('hex');
}

/** `X-Lamna-Signature: t=<unixMs>,v1=<hex>` — HMAC-SHA256 over `${t}.${rawBody}` */
export function signWebhookPayload(secret: string, timestampMs: string, rawBody: string): string {
  return createHmac('sha256', secret).update(`${timestampMs}.${rawBody}`).digest('hex');
}
