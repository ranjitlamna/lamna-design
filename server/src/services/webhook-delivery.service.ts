import { prisma } from '../db.js';
import { logger } from '../logger.js';
import { signWebhookPayload, type WebhookEventId } from './webhook.service.js';

const BASE_DELAY_MS = 3_000;
const MAX_DELAY_MS = 5 * 60_000;
const POLL_MS = 2_000;
let timer: ReturnType<typeof setInterval> | null = null;

function backoffMs(attempt: number): number {
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1));
}

function eventsMatch(csv: string, event: WebhookEventId): boolean {
  return csv
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean)
    .includes(event);
}

export async function scheduleWebhookDeliveries(
  orgId: string,
  event: WebhookEventId,
  payload: Record<string, unknown>
): Promise<void> {
  const subs = await prisma.webhookSubscription.findMany({
    where: { orgId, enabled: true },
  });
  if (subs.length === 0) return;

  const envelope = {
    event,
    ts: new Date().toISOString(),
    data: payload,
  };
  const rawBody = JSON.stringify(envelope);

  for (const sub of subs) {
    if (!eventsMatch(sub.events, event)) continue;
    if (!/^https:\/\//i.test(sub.url)) {
      logger.warn({ orgId, id: sub.id }, 'webhook skipped: url must be https');
      continue;
    }
    const row = await prisma.webhookDelivery.create({
      data: {
        subscriptionId: sub.id,
        orgId,
        event,
        payload: rawBody,
        status: 'pending',
        attempts: 0,
        maxAttempts: 8,
      },
    });
    void processWebhookDelivery(row.id);
  }
}

async function sendOnce(
  url: string,
  secret: string,
  rawBody: string,
  event: string
): Promise<{ ok: boolean; httpStatus?: number; snippet?: string; err?: string }> {
  const timestampMs = String(Date.now());
  const v1 = signWebhookPayload(secret, timestampMs, rawBody);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Lamna-Signature': `t=${timestampMs},v1=${v1}`,
        'X-Lamna-Event': event,
      },
      body: rawBody,
    });
    const text = await res.text();
    const snippet = text.slice(0, 512);
    if (res.ok) return { ok: true, httpStatus: res.status, snippet };
    return { ok: false, httpStatus: res.status, snippet, err: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, err: err instanceof Error ? err.message : String(err) };
  }
}

/** Exported for admin “retry DLQ” and tests. */
export async function processWebhookDelivery(id: string): Promise<void> {
  const row = await prisma.webhookDelivery.findUnique({
    where: { id },
    include: { subscription: true },
  });
  if (!row || row.status === 'delivered' || row.status === 'dead') return;
  if (row.status === 'inflight') return;
  const now = new Date();
  if (row.nextRetryAt && row.nextRetryAt > now) return;

  const claimed = await prisma.webhookDelivery.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'inflight' },
  });
  if (claimed.count === 0) return;

  const sub = row.subscription;
  let result: Awaited<ReturnType<typeof sendOnce>>;
  try {
    result = await sendOnce(sub.url, sub.secret, row.payload, row.event);
  } catch (err) {
    result = { ok: false, err: err instanceof Error ? err.message : String(err) };
  }

  if (result.ok) {
    await prisma.webhookDelivery.updateMany({
      where: { id, status: 'inflight' },
      data: {
        status: 'delivered',
        httpStatus: result.httpStatus ?? null,
        responseSnippet: result.snippet ?? null,
        lastError: null,
        nextRetryAt: null,
      },
    });
    return;
  }

  const nextAttempts = row.attempts + 1;
  if (nextAttempts >= row.maxAttempts) {
    await prisma.webhookDelivery.updateMany({
      where: { id, status: 'inflight' },
      data: {
        status: 'dead',
        attempts: nextAttempts,
        httpStatus: result.httpStatus ?? null,
        lastError: result.err ?? 'delivery_failed',
        responseSnippet: result.snippet ?? null,
        nextRetryAt: null,
      },
    });
    logger.warn({ id, orgId: row.orgId, attempts: nextAttempts }, 'webhook delivery moved to dead letter');
    return;
  }

  const delay = backoffMs(nextAttempts);
  await prisma.webhookDelivery.updateMany({
    where: { id, status: 'inflight' },
    data: {
      status: 'pending',
      attempts: nextAttempts,
      httpStatus: result.httpStatus ?? null,
      lastError: result.err ?? 'delivery_failed',
      responseSnippet: result.snippet ?? null,
      nextRetryAt: new Date(Date.now() + delay),
    },
  });
}

async function tickDeliveries(): Promise<void> {
  const stale = new Date(Date.now() - 120_000);
  await prisma.webhookDelivery.updateMany({
    where: { status: 'inflight', updatedAt: { lt: stale } },
    data: { status: 'pending' },
  });

  const rows = await prisma.webhookDelivery.findMany({
    where: { status: 'pending' },
    take: 40,
    orderBy: [{ nextRetryAt: 'asc' }, { createdAt: 'asc' }],
  });
  const now = new Date();
  const due = rows.filter(
    (r) => r.attempts < r.maxAttempts && (!r.nextRetryAt || r.nextRetryAt <= now)
  );
  for (const r of due) {
    // eslint-disable-next-line no-await-in-loop
    await processWebhookDelivery(r.id);
  }
}

export function startWebhookDeliveryWorker(): void {
  if (timer) return;
  timer = setInterval(() => {
    void tickDeliveries().catch((err) => logger.warn({ err }, 'webhook delivery tick failed'));
  }, POLL_MS);
}

export function stopWebhookDeliveryWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
