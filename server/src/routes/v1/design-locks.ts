/**
 * Edit-lock endpoints (Phase 12 — 2026-05-07).
 *
 * Mounted at `/api/v1/designs/:id/lock`. The concurrent edit lock is advisory
 * (D8): it names a primary saver. It does not reject REST writes.
 *
 * `/api/v1/designs/:id/workflow-lock` is a separate hard freeze (`review` |
 * `print`). While set, design-content writes return 423. The holder or an
 * admin clears it. It does not change `lockedByUserId`.
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { BadRequest, Forbidden, NotFound, Unauthorized } from '../../errors.js';
import { prisma } from '../../db.js';
import { env } from '../../config/env.js';
import * as notifications from '../../services/notifications.service.js';
import * as audit from '../../services/audit.service.js';
import { parseWorkflowLock, workflowLockHttpError } from '../../services/workflow-lock.js';

const lockColumns = {
  id: true,
  lockedByUserId: true,
  lockedAt: true,
  workflowLock: true,
  workflowLockedByUserId: true,
  workflowLockedAt: true,
} as const;

function lockJson(
  d: {
    id: string;
    lockedByUserId: string | null;
    lockedAt: Date | null;
    workflowLock: string | null;
    workflowLockedByUserId: string | null;
    workflowLockedAt: Date | null;
  },
  userId: string
) {
  const workflowLock = parseWorkflowLock(d.workflowLock);
  return {
    designId: d.id,
    lockedByUserId: d.lockedByUserId,
    lockedAt: d.lockedAt,
    isMine: d.lockedByUserId === userId,
    workflowLock,
    workflowLockedByUserId: workflowLock ? d.workflowLockedByUserId : null,
    workflowLockedAt: workflowLock ? d.workflowLockedAt : null,
    workflowLockIsMine: Boolean(workflowLock && d.workflowLockedByUserId === userId),
  };
}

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
      select: lockColumns,
    });
    if (!d) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    res.json(lockJson(d, user.id));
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
      select: lockColumns,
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
        select: lockColumns,
      });
      res.json(lockJson(updated, user.id));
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
      select: lockColumns,
    });
    res.json(lockJson(updated, user.id));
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
      select: lockColumns,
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
      select: lockColumns,
    });
    res.json(lockJson(updated, user.id));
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

const WorkflowLockBody = z.object({
  reason: z.enum(['review', 'print']),
});

router.post(
  '/:id/workflow-lock',
  validateParams(IdParam),
  validateBody(WorkflowLockBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const reason = WorkflowLockBody.parse(req.body).reason;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: lockColumns,
    });
    if (!d) throw NotFound('Design not found');
    const current = parseWorkflowLock(d.workflowLock);
    const isAdmin = (user.roles ?? []).includes('admin');
    if (current && d.workflowLockedByUserId !== user.id && !isAdmin) {
      throw workflowLockHttpError(current);
    }
    if (current === reason && d.workflowLockedByUserId === user.id) {
      res.json(lockJson(d, user.id));
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.update({
      where: { id: d.id },
      data: {
        workflowLock: reason,
        workflowLockedByUserId: user.id,
        workflowLockedAt: new Date(),
      },
      select: lockColumns,
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design.workflow_lock',
      subjectType: 'Design',
      subjectId: d.id,
      meta: { workflowLock: reason },
    });
    res.json(lockJson(updated, user.id));
  })
);

router.delete(
  '/:id/workflow-lock',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
      select: lockColumns,
    });
    if (!d) throw NotFound('Design not found');
    const current = parseWorkflowLock(d.workflowLock);
    if (!current) {
      res.json(lockJson(d, user.id));
      return;
    }
    const isAdmin = (user.roles ?? []).includes('admin');
    if (d.workflowLockedByUserId !== user.id && !isAdmin) {
      throw Forbidden('Only the person who locked the file, or an admin, can unlock it.');
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.update({
      where: { id: d.id },
      data: {
        workflowLock: null,
        workflowLockedByUserId: null,
        workflowLockedAt: null,
      },
      select: lockColumns,
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design.workflow_unlock',
      subjectType: 'Design',
      subjectId: d.id,
      meta: { workflowLock: current },
    });
    res.json(lockJson(updated, user.id));
  })
);

export default router;
