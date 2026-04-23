import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { Unauthorized, NotFound } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import * as audit from '../../services/audit.service.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

const CreateMaterialSchema = z.object({
  name: z.string().min(1).max(120),
  edgebandingNotation: z.string().max(32).optional(),
  pricePerSqm: z.number().nonnegative().optional(),
  grainDirection: z.enum(['length', 'width', 'none']).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await prisma.material.findMany({
      where: { orgId: user.orgId },
      orderBy: { name: 'asc' },
    });
    res.json({
      items: items.map((m) => ({
        id: m.id,
        name: m.name,
        edgebandingNotation: m.edgebandingNotation ?? undefined,
        pricePerSqm: m.pricePerSqm ?? undefined,
        grainDirection: (m.grainDirection ?? undefined) as
          | 'length'
          | 'width'
          | 'none'
          | undefined,
      })),
    });
  })
);

router.post(
  '/',
  requireRole('admin'),
  validateBody(CreateMaterialSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateMaterialSchema.parse(req.body);
    const created = await prisma.material.create({
      data: { ...body, orgId: user.orgId },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'material.create',
      subjectType: 'Material',
      subjectId: created.id,
    });
    res.status(201).json({
      id: created.id,
      name: created.name,
      edgebandingNotation: created.edgebandingNotation ?? undefined,
      pricePerSqm: created.pricePerSqm ?? undefined,
      grainDirection: created.grainDirection ?? undefined,
    });
  })
);

router.delete(
  '/:id',
  requireRole('admin'),
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.material.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) throw NotFound('Material not found');
    await prisma.material.delete({ where: { id: existing.id } });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'material.delete',
      subjectType: 'Material',
      subjectId: existing.id,
    });
    res.status(204).end();
  })
);

export default router;
