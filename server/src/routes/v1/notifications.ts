import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import * as notif from '../../services/notifications.service.js';
import { PrefsSchema, getPrefs, setPrefs } from '../../services/notification-prefs.service.js';
import { sendEmail, sendSlack } from '../../services/notification-transports.js';
import { prisma } from '../../db.js';

const router = Router();

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  unreadOnly: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

router.get(
  '/',
  validateQuery(ListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ListQuery.parse(req.query);
    const opts: { limit?: number; unreadOnly?: boolean } = { unreadOnly: !!q.unreadOnly };
    if (q.limit !== undefined) opts.limit = q.limit;
    const { items, unread } = await notif.listForUser(user.id, opts);
    res.json({
      items: items.map((i) => ({
        id: i.id,
        kind: i.kind,
        title: i.title,
        body: i.body,
        href: i.href,
        readAt: i.readAt,
        createdAt: i.createdAt,
        meta: i.meta ? safeParse(i.meta) : null,
      })),
      unread,
    });
  })
);

const ReadBody = z.object({
  ids: z.union([z.array(z.string().min(1).max(64)).min(1).max(200), z.literal('all')]),
});

router.post(
  '/read',
  validateBody(ReadBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = ReadBody.parse(req.body);
    const updated = await notif.markRead(user.id, body.ids);
    res.json({ updated });
  })
);

// ---------------------------------------------------------------------------
// Per-user notification preferences (Phase 11 — r3). Read-write for the
// signed-in user only; admin overrides intentionally not exposed yet.
// ---------------------------------------------------------------------------

router.get(
  '/prefs',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const prefs = await getPrefs(user.id);
    res.json(prefs);
  })
);

router.put(
  '/prefs',
  validateBody(PrefsSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const prefs = await setPrefs(user.id, PrefsSchema.parse(req.body));
    res.json(prefs);
  })
);

const TestBody = z.object({
  channel: z.enum(['email', 'slack']),
});

/** Sends a smoke-test notification to the caller's configured transport. */
router.post(
  '/test',
  validateBody(TestBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = TestBody.parse(req.body);
    const prefs = await getPrefs(user.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const u = await (prisma as any).user.findUnique({
      where: { id: user.id },
      select: { email: true },
    });
    const input = {
      orgId: user.orgId,
      userId: user.id,
      kind: 'info' as const,
      title: 'Lamna test notification',
      body: `If you can read this, your ${body.channel} channel is working.`,
      href: '/',
    };
    if (body.channel === 'email') {
      const to = prefs.email ?? u?.email;
      if (!to) {
        res.status(400).json({ error: 'No email on file or in prefs.' });
        return;
      }
      await sendEmail({ to }, input);
    } else {
      const url = prefs.slackUrl ?? process.env.SLACK_WEBHOOK_URL;
      if (!url) {
        res.status(400).json({ error: 'No Slack webhook URL configured.' });
        return;
      }
      await sendSlack({ webhookUrl: url }, input);
    }
    res.json({ sent: true });
  })
);

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export default router;
