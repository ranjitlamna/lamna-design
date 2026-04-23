/**
 * Notification transports (Phase 11 — r3).
 *
 * Three pluggable sinks driven by env + per-user prefs:
 *
 *  - `inApp`  — always backed by the {@link prisma.notification} table; the
 *               only sink that's "transactional" because it powers the bell.
 *  - `email`  — SMTP via nodemailer when `SMTP_URL` is set; otherwise a
 *               console-stub (devs see `[email]` logs without setup).
 *  - `slack`  — POSTs an `Incoming Webhook` payload to the org-wide
 *               `SLACK_WEBHOOK_URL` or a per-user URL from prefs.
 *  - `teams`  — POSTs a simple MessageCard-compatible JSON to `TEAMS_WEBHOOK_URL`
 *               or per-user `teamsUrl` from prefs (WS-D-26).
 *
 * Transports never throw — failures are logged and swallowed so a flaky
 * external dependency cannot block the producing request.
 */
import type { NotifyInput } from './notifications.service.js';

interface SmtpTransport {
  sendMail: (msg: { from: string; to: string; subject: string; text: string; html?: string }) => Promise<unknown>;
}

let smtpTransport: SmtpTransport | null = null;
let smtpInit = false;

async function getSmtp(): Promise<SmtpTransport | null> {
  if (smtpInit) return smtpTransport;
  smtpInit = true;
  const url = process.env.SMTP_URL;
  if (!url) return null;
  try {
    // Optional dep — load lazily so the server still boots without nodemailer.
    // nodemailer is an optional dep — install it to enable SMTP. We use a
    // string-built specifier so tsc doesn't try to resolve types statically
    // and fail builds on machines that haven't run `npm install` yet.
    const moduleName = 'nodemailer';
    const mod = (await import(/* @vite-ignore */ moduleName)) as unknown as {
      createTransport: (url: string) => SmtpTransport;
    };
    smtpTransport = mod.createTransport(url);
    // eslint-disable-next-line no-console
    console.log('[notify] SMTP transport initialised');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[notify] SMTP_URL set but nodemailer not installed — emails will be logged only', err);
  }
  return smtpTransport;
}

export interface EmailTarget {
  to: string;
  fromName?: string;
}

export async function sendEmail(target: EmailTarget, input: NotifyInput): Promise<void> {
  const subject = `[Lamna] ${input.title}`;
  const lines = [input.title];
  if (input.body) lines.push('', input.body);
  if (input.href) lines.push('', `Open: ${publicUrl(input.href)}`);
  const text = lines.join('\n');
  const transport = await getSmtp();
  const fromName = target.fromName ?? 'Lamna Design';
  const fromAddr = process.env.SMTP_FROM ?? 'no-reply@lamna.local';
  const from = `"${fromName}" <${fromAddr}>`;

  if (!transport) {
    // eslint-disable-next-line no-console
    console.log(`[email→${target.to}] ${subject}\n${text}`);
    return;
  }
  try {
    await transport.sendMail({ from, to: target.to, subject, text });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[notify] SMTP send failed for ${target.to}:`, err);
  }
}

export interface SlackTarget {
  webhookUrl: string;
}

export interface TeamsTarget {
  webhookUrl: string;
}

export async function sendSlack(target: SlackTarget, input: NotifyInput): Promise<void> {
  const blocks: unknown[] = [
    {
      type: 'section',
      text: { type: 'mrkdwn', text: `*${input.title}*${input.body ? `\n${input.body}` : ''}` },
    },
  ];
  if (input.href) {
    blocks.push({
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Open in Lamna' },
          url: publicUrl(input.href),
        },
      ],
    });
  }
  try {
    const res = await fetch(target.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: input.title, blocks }),
    });
    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.warn(`[notify] Slack webhook returned ${res.status} for kind=${input.kind}`);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[notify] Slack webhook failed:', err);
  }
}

function publicUrl(href: string): string {
  if (/^https?:\/\//i.test(href)) return href;
  const base = (process.env.PUBLIC_WEB_URL ?? 'http://localhost:5173').replace(/\/$/, '');
  return `${base}${href.startsWith('/') ? '' : '/'}${href}`;
}

/** Microsoft Teams / Office365 connector incoming webhook (text summary). */
export async function sendTeams(target: TeamsTarget, input: NotifyInput): Promise<void> {
  const card = {
    '@type': 'MessageCard',
    '@context': 'https://schema.org/extensions',
    summary: input.title,
    themeColor: '0078D4',
    title: input.title,
    text: [input.body, input.href ? `Open: ${publicUrl(input.href)}` : ''].filter(Boolean).join('\n\n'),
  };
  try {
    const res = await fetch(target.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(card),
    });
    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.warn(`[notify] Teams webhook returned ${res.status} for kind=${input.kind}`);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[notify] Teams webhook failed:', err);
  }
}

/**
 * WS-D-26 — browser Web Push (VAPID).
 *
 * Requires `web-push` (optional dep) and the `VAPID_PUBLIC_KEY` /
 * `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` env vars. When the package or
 * keys are missing we fall back to a console stub so the bell still
 * works in dev.
 */
interface WebPushSubLike {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface WebPushModule {
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (sub: WebPushSubLike, payload: string, opts?: unknown) => Promise<unknown>;
}

let webPushMod: WebPushModule | null = null;
let webPushInit = false;

async function getWebPush(): Promise<WebPushModule | null> {
  if (webPushInit) return webPushMod;
  webPushInit = true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? 'mailto:no-reply@lamna.local';
  if (!pub || !priv) return null;
  try {
    const moduleName = 'web-push';
    const mod = (await import(/* @vite-ignore */ moduleName)) as unknown as WebPushModule;
    mod.setVapidDetails(subject, pub, priv);
    webPushMod = mod;
    // eslint-disable-next-line no-console
    console.log('[notify] Web Push (VAPID) transport initialised');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[notify] VAPID keys set but `web-push` not installed — push will be logged only', err);
  }
  return webPushMod;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  authKey: string;
  /** Optional id used by the caller to prune dead subscriptions on 410. */
  subscriptionId?: string;
}

export interface PushSendResult {
  ok: boolean;
  /** True when the push endpoint reported the subscription is gone (HTTP 404/410). */
  expired?: boolean;
}

export async function sendPush(target: PushTarget, input: NotifyInput): Promise<PushSendResult> {
  const payload = JSON.stringify({
    title: input.title,
    body: input.body ?? '',
    href: input.href ? publicUrl(input.href) : undefined,
    kind: input.kind,
    meta: input.meta ?? null,
  });
  const mod = await getWebPush();
  if (!mod) {
    // eslint-disable-next-line no-console
    console.log(`[push→${target.endpoint.slice(0, 60)}…] ${input.title}`);
    return { ok: true };
  }
  try {
    await mod.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.authKey } },
      payload,
      { TTL: 60 * 60 * 24 }
    );
    return { ok: true };
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    const expired = status === 404 || status === 410;
    if (!expired) {
      // eslint-disable-next-line no-console
      console.warn(`[notify] Web Push send failed (status=${status}):`, err);
    }
    return { ok: false, expired };
  }
}

/** Test hook for unit tests + admin "send test notification" endpoint. */
export function _resetTransports(): void {
  smtpTransport = null;
  smtpInit = false;
  webPushMod = null;
  webPushInit = false;
}
