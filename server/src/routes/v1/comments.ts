import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { NotFound, Unauthorized } from '../../errors.js';
import * as notifications from '../../services/notifications.service.js';

const FACTORY_WO_STATES = ['cutting', 'edging', 'assembly', 'shipped'] as const;

const router = Router();

const ListQuery = z.object({
  designId: z.string().min(1).max(128),
});

const CreateBody = z.object({
  designId: z.string().min(1).max(128),
  body: z.string().min(1).max(4000),
  anchorRoomId: z.string().max(128).optional(),
  anchorX: z.number().finite().optional(),
  anchorY: z.number().finite().optional(),
  anchorModuleId: z.string().max(128).optional(),
  sceneId: z.string().max(128).optional(),
  cameraJson: z.string().max(8000).optional(),
  threadId: z.string().max(128).optional(),
  anchorCutlistPanel: z.string().max(120).optional(),
  anchorWorkOrderId: z.string().max(128).optional(),
});

const PatchBody = z.object({
  body: z.string().min(1).max(4000).optional(),
  resolved: z.boolean().optional(),
});

const IdParam = z.object({ id: z.string().min(1).max(128) });

router.get(
  '/',
  validateQuery(ListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = await (prisma as any).comment.findMany({
      where: { designId: String(req.query.designId), orgId: user.orgId },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    res.json({ items });
  })
);

router.post(
  '/',
  validateBody(CreateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateBody.parse(req.body);

    const design = await prisma.design.findFirst({
      where: { id: body.designId, orgId: user.orgId },
      select: { id: true },
    });
    if (!design) throw NotFound('Design not found');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const created = await (prisma as any).comment.create({
      data: {
        ...body,
        orgId: user.orgId,
        authorId: user.id,
        authorName: user.fullName ?? null,
        threadId: body.threadId ?? undefined,
      },
    });
    if (!created.threadId) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updated = await (prisma as any).comment.update({
        where: { id: created.id },
        data: { threadId: created.id },
      });
      await maybeNotifyFactoryComment(user.orgId, user.id, body, updated);
      res.status(201).json(updated);
      return;
    }
    await maybeNotifyFactoryComment(user.orgId, user.id, body, created);
    res.status(201).json(created);
  })
);

async function maybeNotifyFactoryComment(
  orgId: string,
  authorId: string,
  body: z.infer<typeof CreateBody>,
  created: { id: string; anchorCutlistPanel?: string | null; body: string }
) {
  const panel = body.anchorCutlistPanel?.trim();
  if (!panel) return;

  const wo = body.anchorWorkOrderId
    ? await prisma.workOrder.findFirst({
        where: { id: body.anchorWorkOrderId, orgId, designId: body.designId },
        select: { id: true, state: true },
      })
    : await prisma.workOrder.findFirst({
        where: {
          designId: body.designId,
          orgId,
          state: { in: [...FACTORY_WO_STATES] },
        },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, state: true },
      });
  if (!wo) return;

  await notifications
    .notifyOrg({
      orgId,
      excludeUserIds: [authorId],
      kind: 'factory.comment',
      title: `Factory note · ${panel}`,
      body: created.body.slice(0, 200),
      href: `/design/${body.designId}`,
      meta: { commentId: created.id, panel, workOrderId: wo.id, state: wo.state },
    })
    .catch(() => undefined);
}

router.patch(
  '/:id',
  validateParams(IdParam),
  validateBody(PatchBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const patch = PatchBody.parse(req.body);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const existing = await (prisma as any).comment.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) throw NotFound('Comment not found');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).comment.update({
      where: { id: existing.id },
      data: patch,
    });
    res.json(updated);
  })
);

router.delete(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).comment.deleteMany({
      where: { id: req.params.id, orgId: user.orgId },
    });
    res.status(204).end();
  })
);

export default router;
