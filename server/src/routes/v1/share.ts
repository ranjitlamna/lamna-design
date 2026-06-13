import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { Unauthorized, NotFound, Forbidden } from '../../errors.js';
import { createShareToken, verifyShareToken } from '../../services/share.service.js';
import { revokeShareToken } from '../../services/share-revocation.service.js';
import * as audit from '../../services/audit.service.js';
import { prisma } from '../../db.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });
const CreateBody = z
  .object({
    scope: z.enum(['preview', 'ar', 'tour']).default('ar'),
    ttlSeconds: z.number().int().min(60).max(60 * 60 * 24 * 90).optional(),
    tourId: z.string().min(1).max(128).optional(),
  })
  .refine((b) => b.scope !== 'tour' || Boolean(b.tourId?.trim()), {
    message: 'tourId is required when scope is tour',
    path: ['tourId'],
  });

const RevokeBody = z.object({
  token: z.string().min(8).max(2048),
});

async function mintShareToken(
  req: { params: { id?: string }; body: unknown; user?: { id: string; orgId: string } | null },
  res: { status: (n: number) => { json: (b: unknown) => void } }
) {
  const user = req.user;
  if (!user) throw Unauthorized();
  const body = CreateBody.parse(req.body);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const design = await (prisma as any).design.findFirst({
    where: { id: req.params.id!, orgId: user.orgId },
    select: { id: true, name: true },
  });
  if (!design) throw NotFound('Design not found');
  const token = createShareToken({
    orgId: user.orgId,
    designId: design.id,
    scope: body.scope,
    ...(body.scope === 'tour' && body.tourId ? { tourId: body.tourId.trim() } : {}),
    ...(body.ttlSeconds !== undefined ? { ttlSeconds: body.ttlSeconds } : {}),
  });
  await audit.record({
    orgId: user.orgId,
    actorId: user.id,
    action: 'share.create',
    subjectType: 'Design',
    subjectId: design.id,
    meta: {
      scope: body.scope,
      ttlSeconds: body.ttlSeconds ?? null,
      tourId: body.scope === 'tour' ? (body.tourId ?? '').trim() || null : null,
    },
  });
  res.status(201).json({ token, designId: design.id, scope: body.scope });
}

router.post(
  '/designs/:id',
  validateParams(IdParam),
  validateBody(CreateBody),
  asyncHandler(async (req, res) => mintShareToken(req, res))
);

/** Track 7.1 alias — same as POST /share/designs/:id */
router.post(
  '/designs/:id/share-links',
  validateParams(IdParam),
  validateBody(CreateBody),
  asyncHandler(async (req, res) => mintShareToken(req, res))
);

async function revokeShareTokenRoute(
  req: { params: { id?: string }; body: unknown; user?: { id: string; orgId: string } | null },
  res: { status: (n: number) => { end: () => void } }
) {
  const user = req.user;
  if (!user) throw Unauthorized();
  const body = RevokeBody.parse(req.body);
  const payload = verifyShareToken(body.token);
  if (!payload || payload.designId !== req.params.id) throw Forbidden('Invalid share token');
  const design = await prisma.design.findFirst({
    where: { id: req.params.id!, orgId: user.orgId },
    select: { id: true },
  });
  if (!design) throw NotFound('Design not found');
  await revokeShareToken(user.orgId, design.id, body.token, new Date(payload.exp * 1000));
  await audit.record({
    orgId: user.orgId,
    actorId: user.id,
    action: 'share.revoke',
    subjectType: 'Design',
    subjectId: design.id,
  });
  res.status(204).end();
}

router.post(
  '/designs/:id/revoke',
  validateParams(IdParam),
  validateBody(RevokeBody),
  asyncHandler(async (req, res) => revokeShareTokenRoute(req, res))
);

export {
  mintShareToken,
  revokeShareTokenRoute,
  CreateBody as ShareCreateBody,
  RevokeBody as ShareRevokeBody,
};
export default router;
