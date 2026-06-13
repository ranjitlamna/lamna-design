import { prisma } from '../db.js';
import { channelsFor, parsePrefs } from './notification-prefs.service.js';
import { sendEmail, sendPush, sendSlack, sendTeams } from './notification-transports.js';

/**
 * Notification feed — DB-backed, polled by the bell UI. Server-side producers
 * (work-order, render-job) call {@link notify} or the convenience helpers to
 * fan out to org users. Kept deliberately thin so future channels (email,
 * push) can layer on without touching the call sites.
 */
export type NotificationKind =
  | 'workorder.ready'
  | 'workorder.shipped'
  | 'render.done'
  | 'render.failed'
  | 'comment.mention'
  | 'quote.saved'
  | 'design.lock.request'
  /** T-W10a — project hub pipeline stage changed. */
  | 'design.pipeline'
  /** BI-P1 — designer sent a design to the Production portal (WO created or already linked). */
  | 'design.handoff'
  /** Phase 0.6 — factory events pushed from LamnaPlus (webhook channel). */
  | 'plus.jobwork.status'
  | 'plus.label.scan'
  | 'plus.stock.change'
  | 'plus.catalog.change'
  /** R7-P1.4 — factory-anchored panel comment on released work order. */
  | 'factory.comment'
  | 'info';

export interface NotifyInput {
  orgId: string;
  /** Single recipient. Use {@link notifyOrg} to fan out to all org users. */
  userId: string;
  kind: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  meta?: Record<string, unknown>;
}

export async function notify(input: NotifyInput): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const user = await (prisma as any).user.findUnique({
    where: { id: input.userId },
    select: { email: true, notificationPrefs: true },
  });
  const prefs = parsePrefs(user?.notificationPrefs ?? null);
  const channels = channelsFor(prefs, input.kind);

  if (channels.inApp) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).notification.create({
      data: {
        orgId: input.orgId,
        userId: input.userId,
        kind: input.kind,
        title: input.title,
        body: input.body ?? null,
        href: input.href ?? null,
        meta: input.meta ? JSON.stringify(input.meta) : null,
      },
    });
  }

  // Side-channel transports run after the in-app row so the bell stays
  // authoritative even if SMTP/Slack are flaky. Fire-and-forget.
  if (channels.email) {
    const to = prefs.email ?? user?.email ?? null;
    if (to) {
      void sendEmail({ to }, input);
    }
  }
  if (channels.slack) {
    const url = prefs.slackUrl ?? process.env.SLACK_WEBHOOK_URL;
    if (url) {
      void sendSlack({ webhookUrl: url }, input);
    }
  }
  if (channels.teams) {
    const url = prefs.teamsUrl ?? process.env.TEAMS_WEBHOOK_URL;
    if (url) {
      void sendTeams({ webhookUrl: url }, input);
    }
  }
  if (channels.push) {
    void deliverPushFor(input);
  }
}

/**
 * WS-D-26 — fan out a notification to every active Web Push subscription
 * the user has registered (one per browser/device). Subscriptions whose
 * push-service reports `410 Gone` are pruned so the next call doesn't
 * keep retrying dead endpoints.
 */
async function deliverPushFor(input: NotifyInput): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const subs = await (prisma as any).webPushSubscription.findMany({
      where: { userId: input.userId, orgId: input.orgId },
      select: { id: true, endpoint: true, p256dh: true, authKey: true },
    });
    const expiredIds: string[] = [];
    await Promise.all(
      subs.map(async (s: { id: string; endpoint: string; p256dh: string; authKey: string }) => {
        const result = await sendPush(
          { endpoint: s.endpoint, p256dh: s.p256dh, authKey: s.authKey, subscriptionId: s.id },
          input
        );
        if (result.expired) expiredIds.push(s.id);
      })
    );
    if (expiredIds.length) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any).webPushSubscription.deleteMany({ where: { id: { in: expiredIds } } });
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[notify] Web Push fan-out failed:', err);
  }
}

/** Fan out to every user in the org (e.g. broadcasts). */
export async function notifyOrg(
  input: Omit<NotifyInput, 'userId'> & { excludeUserIds?: string[] }
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const users = await (prisma as any).user.findMany({
    where: { orgId: input.orgId },
    select: { id: true },
  });
  const exclude = new Set(input.excludeUserIds ?? []);
  await Promise.all(
    users
      .filter((u: { id: string }) => !exclude.has(u.id))
      .map((u: { id: string }) => notify({ ...input, userId: u.id }))
  );
}

export interface NotificationRow {
  id: string;
  orgId: string;
  userId: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  meta: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export async function listForUser(
  userId: string,
  opts: { limit?: number; unreadOnly?: boolean } = {}
): Promise<{ items: NotificationRow[]; unread: number }> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: NotificationRow[] = await (prisma as any).notification.findMany({
    where: { userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const unread = await (prisma as any).notification.count({ where: { userId, readAt: null } });
  return { items, unread };
}

export async function markRead(userId: string, ids: string[] | 'all'): Promise<number> {
  const where = ids === 'all' ? { userId, readAt: null } : { userId, id: { in: ids } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await (prisma as any).notification.updateMany({
    where,
    data: { readAt: new Date() },
  });
  return res.count;
}
