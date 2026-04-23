import { createHmac, randomBytes } from 'node:crypto';

export type WebhookEventId =
  | 'work_order.updated'
  | 'quote.saved'
  | 'design.updated'
  /** WS-P2-20 — fired by `recordMesUsage()` per billable shop-floor event. */
  | 'mes.usage.recorded';

export function generateWebhookSecret(): string {
  return randomBytes(32).toString('hex');
}

/** `X-Lamna-Signature: t=<unixMs>,v1=<hex>` — HMAC-SHA256 over `${t}.${rawBody}` */
export function signWebhookPayload(secret: string, timestampMs: string, rawBody: string): string {
  return createHmac('sha256', secret).update(`${timestampMs}.${rawBody}`).digest('hex');
}
