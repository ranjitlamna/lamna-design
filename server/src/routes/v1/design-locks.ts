/**
 * Edit-lock endpoints (Phase 12 — 2026-05-07).
 *
 * Mounted at `/api/v1/designs/:id/lock`. The lock is advisory — it gives a
 * predictable owner for non-Yjs edits (sheet PDF export, manual cutlist push,
 * stylepack reapply, mfg-rules edit). Yjs-driven canvas writes still flow
 * through the Yjs server which has its own concurrency model.
 *
 * Concurrent designs.update() calls now check `lockedByUserId`; if it's set
 * and not equal to the requesting user, we return 423 Locked.
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { BadRequest, Unauthorized } from '../../errors.js';
import { prisma } from '../../db.js';
import { env } from '../../config/env.js';
import * as notifications from '../../services/notifications.service.js';

const router = Router({ mergeParams: true });

const IdParam = z.object({ id: z.string().min(1).max(128) });
const RequestReleaseBody = z.object({
  note: z.string().max(300).optional(),
});

router.get(
  '/:id/lock',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: { id: true, lockedByUserId: true, lockedAt: true },
    });
    if (!d) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    res.json({
      designId: d.id,
      lockedByUserId: d.lockedByUserId,
      lockedAt: d.lockedAt,
      isMine: d.lockedByUserId === user.id,
    });
  })
);

/**
 * Ask the current lock holder to release (in-app bell + optional email).
 * Does not change the lock — only notifies `lockedByUserId`.
 */
router.post(
  '/:id/lock/request-release',
  validateParams(IdParam),
  validateBody(RequestReleaseBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = RequestReleaseBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: { id: true, name: true, lockedByUserId: true },
    });
    if (!d) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    if (!d.lockedByUserId) throw BadRequest('No one is holding the edit lock');
    if (d.lockedByUserId === user.id) throw BadRequest('You already hold the lock');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const me = await (prisma as any).user.findUnique({
      where: { id: user.id },
      select: { email: true },
    });
    const label = (me?.email as string | undefined)?.trim() || user.id;
    await notifications.notify({
      orgId: user.orgId,
      userId: d.lockedByUserId,
      kind: 'design.lock.request',
      title: `${label} asked you to release the edit lock`,
      body: `Design "${d.name}" — finish up when you can so they can edit.${body.note ? ` Note: ${body.note}` : ''}`,
      href: `/design/${d.id}`,
      meta: { designLockRequest: true, designId: d.id, fromUserId: user.id },
    });
    res.status(204).end();
  })
);

/**
 * Force-acquire the edit lock when another user holds it — only if the
 * lock is **stale** (no heartbeat longer than `DESIGN_LOCK_STALE_MINUTES`)
 * or the caller is an **admin**. Fresh locks return 423 so designers can't
 * silently clobber each other (Phase A — roadmap A4.1).
 */
router.post(
  '/:id/lock/takeover',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: { id: true, lockedByUserId: true, lockedAt: true },
    });
    if (!d) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    if (!d.lockedByUserId || d.lockedByUserId === user.id) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updated = await (prisma as any).design.update({
        where: { id: req.params.id },
        data: { lockedByUserId: user.id, lockedAt: new Date() },
        select: { id: true, lockedByUserId: true, lockedAt: true },
      });
      res.json({
        designId: updated.id,
        lockedByUserId: updated.lockedByUserId,
        lockedAt: updated.lockedAt,
        isMine: true,
      });
      return;
    }
    const isAdmin = (user.roles ?? []).includes('admin');
    const staleMs = env.DESIGN_LOCK_STALE_MINUTES * 60_000;
    const lockedAt = d.lockedAt ? new Date(d.lockedAt).getTime() : 0;
    const stale = !lockedAt || Date.now() - lockedAt > staleMs;
    if (!stale && !isAdmin) {
      res.status(423).json({
        error: 'Lock is still held — try again after it goes stale or ask an admin',
        lockedByUserId: d.lockedByUserId,
        lockedAt: d.lockedAt,
        staleAfterMinutes: env.DESIGN_LOCK_STALE_MINUTES,
      });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.update({
      where: { id: req.params.id },
      data: { lockedByUserId: user.id, lockedAt: new Date() },
      select: { id: true, lockedByUserId: true, lockedAt: true },
    });
    res.json({
      designId: updated.id,
      lockedByUserId: updated.lockedByUserId,
      lockedAt: updated.lockedAt,
      isMine: true,
    });
  })
);

router.post(
  '/:id/lock',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: { id: true, lockedByUserId: true, lockedAt: true },
    });
    if (!d) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    if (d.lockedByUserId && d.lockedByUserId !== user.id) {
      res.status(423).json({
        error: 'Design is locked by another user',
        lockedByUserId: d.lockedByUserId,
        lockedAt: d.lockedAt,
      });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.update({
      where: { id: req.params.id },
      data: { lockedByUserId: user.id, lockedAt: new Date() },
      select: { id: true, lockedByUserId: true, lockedAt: true },
    });
    res.json({
      designId: updated.id,
      lockedByUserId: updated.lockedByUserId,
      lockedAt: updated.lockedAt,
      isMine: true,
    });
  })
);

router.delete(
  '/:id/lock',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: { id: true, lockedByUserId: true },
    });
    if (!d) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    const isAdmin = (user.roles ?? []).includes('admin');
    if (d.lockedByUserId && d.lockedByUserId !== user.id && !isAdmin) {
      res.status(403).json({ error: 'Only the lock holder or an admin can unlock' });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).design.update({
      where: { id: req.params.id },
      data: { lockedByUserId: null, lockedAt: null },
    });
    res.status(204).end();
  })
);

export default router;
