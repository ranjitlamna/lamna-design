import { z } from 'zod';
import { prisma } from '../db.js';
import type { NotificationKind } from './notifications.service.js';

/**
 * Per-user notification routing preferences (Phase 11 — r3).
 *
 * Persisted as JSON in `User.notificationPrefs` so we can iterate the shape
 * without paying for migrations. The shape is intentionally additive:
 *  - `channels` — coarse on/off switches per transport.
 *  - `kinds`    — fine-grained per-kind overrides ("only email me when a
 *                 render fails"); falls back to the coarse switch when a
 *                 kind is missing.
 *  - `slackUrl` — per-user Slack webhook (org-wide one lives in env).
 *  - `email`    — explicit override; defaults to the user's account email.
 */

export const ChannelSchema = z.object({
  inApp: z.boolean().default(true),
  email: z.boolean().default(false),
  slack: z.boolean().default(false),
  teams: z.boolean().default(false),
  /** WS-D-26 — browser Web Push (VAPID). */
  push: z.boolean().default(false),
});

export const KindOverrideSchema = z
  .object({
    inApp: z.boolean().optional(),
    email: z.boolean().optional(),
    slack: z.boolean().optional(),
    teams: z.boolean().optional(),
    push: z.boolean().optional(),
  })
  .strict();

export const PrefsSchema = z.object({
  channels: ChannelSchema.default({ inApp: true, email: false, slack: false, teams: false, push: false }),
  kinds: z.record(z.string(), KindOverrideSchema).default({}),
  slackUrl: z.string().url().optional(),
  /** Per-user Microsoft Teams / Office 365 incoming webhook URL. */
  teamsUrl: z.string().url().optional(),
  email: z.string().email().optional(),
});

export type NotificationPrefs = z.infer<typeof PrefsSchema>;

const DEFAULT_PREFS: NotificationPrefs = {
  channels: { inApp: true, email: false, slack: false, teams: false, push: false },
  kinds: {},
};

export function parsePrefs(raw: string | null | undefined): NotificationPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    return PrefsSchema.parse(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function getPrefs(userId: string): Promise<NotificationPrefs> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const u = await (prisma as any).user.findUnique({
    where: { id: userId },
    select: { notificationPrefs: true },
  });
  return parsePrefs(u?.notificationPrefs ?? null);
}

export async function setPrefs(userId: string, prefs: NotificationPrefs): Promise<NotificationPrefs> {
  const clean = PrefsSchema.parse(prefs);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (prisma as any).user.update({
    where: { id: userId },
    data: { notificationPrefs: JSON.stringify(clean) },
  });
  return clean;
}

/** Resolve which channels are active for a given user + kind. */
export function channelsFor(
  prefs: NotificationPrefs,
  kind: NotificationKind
): { inApp: boolean; email: boolean; slack: boolean; teams: boolean; push: boolean } {
  const base = prefs.channels;
  const override = prefs.kinds[kind] ?? {};
  return {
    inApp: override.inApp ?? base.inApp,
    email: override.email ?? base.email,
    slack: override.slack ?? base.slack,
    teams: override.teams ?? base.teams,
    push: override.push ?? base.push,
  };
}
