import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { Unauthorized } from '../../errors.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({ user: req.user });
});

/**
 * Per-user workspace dock layout. Stored as an opaque JSON string keyed
 * by user id - each browser/device shares the same layout once signed in.
 */
router.get(
  '/layout',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const row = await prisma.user.findUnique({
      where: { id: user.id },
      select: { layout: true },
    });
    const raw = row?.layout ?? null;
    let layout: unknown = null;
    if (raw) {
      try {
        layout = JSON.parse(raw);
      } catch {
        layout = null;
      }
    }
    res.json({ layout });
  })
);

const PatchLayoutSchema = z.object({
  layout: z
    .unknown()
    .refine((v) => v === null || (typeof v === 'object' && v !== null), 'must be an object or null'),
});

router.patch(
  '/layout',
  validateBody(PatchLayoutSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchLayoutSchema.parse(req.body);
    const json = body.layout === null ? null : JSON.stringify(body.layout).slice(0, 32_000);
    await prisma.user.update({
      where: { id: user.id },
      data: { layout: json },
    });
    res.json({ ok: true });
  })
);

/**
 * WS-D-26 — Web Push (VAPID) subscription management.
 *
 * The browser POSTs the `PushSubscription.toJSON()` payload here once
 * the user has accepted the permission prompt. The same row is reused
 * when the SW is reactivated (we upsert on `endpoint`). DELETE removes
 * the subscription when the user opts out.
 *
 * `GET /me/push-config` returns the public VAPID key + whether the
 * server-side transport is enabled, so the client knows whether to
 * even show the toggle.
 */
router.get('/push-config', (_req, res) => {
  res.json({
    enabled: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    publicKey: process.env.VAPID_PUBLIC_KEY ?? null,
  });
});

const PushSubSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  userAgent: z.string().max(512).optional(),
});

router.post(
  '/push-subscriptions',
  validateBody(PushSubSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PushSubSchema.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).webPushSubscription.upsert({
      where: { endpoint: body.endpoint },
      update: {
        userId: user.id,
        orgId: user.orgId,
        p256dh: body.keys.p256dh,
        authKey: body.keys.auth,
        userAgent: body.userAgent ?? null,
        lastUsedAt: new Date(),
      },
      create: {
        userId: user.id,
        orgId: user.orgId,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        authKey: body.keys.auth,
        userAgent: body.userAgent ?? null,
      },
      select: { id: true, endpoint: true, createdAt: true },
    });
    res.status(201).json({ subscription: row });
  })
);

router.delete(
  '/push-subscriptions',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : null;
    if (!endpoint) {
      res.status(400).json({ error: 'Missing ?endpoint=' });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).webPushSubscription.deleteMany({
      where: { endpoint, userId: user.id },
    });
    res.json({ ok: true });
  })
);

export default router;
