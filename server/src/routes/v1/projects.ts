import { Router } from 'express';
import { z } from 'zod';
import {
  CreateProjectRequestSchema,
  PaginationSchema,
} from '@lamna/types';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import * as projects from '../../services/project.service.js';
import { BadRequest } from '../../errors.js';
import { Unauthorized } from '../../errors.js';
import { prisma } from '../../db.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });

const ProjectListQuery = PaginationSchema.extend({
  businessUnitId: z.string().min(1).max(128).optional(),
});

router.get(
  '/',
  validateQuery(ProjectListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ProjectListQuery.parse(req.query);
    const result = await projects.listForOrg(user.orgId, q.cursor, q.limit, q.businessUnitId);
    res.json(result);
  })
);

router.post(
  '/',
  validateBody(CreateProjectRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateProjectRequestSchema.parse(req.body);
    const project = await projects.create(user.orgId, user.id, body.name);
    res.status(201).json({
      id: project.id,
      orgId: project.orgId,
      name: project.name,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    });
  })
);

const PatchProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  salesChannelId: z.union([z.string().min(1).max(128), z.null()]).optional(),
});

router.patch(
  '/:id',
  validateParams(IdParam),
  validateBody(PatchProjectSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchProjectSchema.parse(req.body);
    if (!body.name?.trim() && body.salesChannelId === undefined) {
      throw BadRequest('Provide name and/or salesChannelId');
    }
    let updated = await projects.getOrThrow(user.orgId, req.params.id!);
    if (body.name?.trim()) {
      updated = await projects.rename(user.orgId, user.id, req.params.id!, body.name.trim());
    }
    if (body.salesChannelId !== undefined) {
      updated = await projects.patchProjectSalesChannel(
        user.orgId,
        user.id,
        req.params.id!,
        body.salesChannelId
      );
    }
    res.json({
      id: updated.id,
      orgId: updated.orgId,
      name: updated.name,
      salesChannelId: updated.salesChannelId ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    });
  })
);

const LinkBody = z.object({
  lamnaPlusProjectId: z
    .union([z.coerce.number().int().min(1), z.null()])
    .optional(),
});

router.put(
  '/:id/lamnaplus-link',
  validateParams(IdParam),
  validateBody(LinkBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = LinkBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const project = await (prisma as any).project.findFirst({
      where: { id: req.params.id!, orgId: user.orgId },
    });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).project.update({
      where: { id: project.id },
      data: {
        lamnaPlusProjectId:
          body.lamnaPlusProjectId == null ? null : String(body.lamnaPlusProjectId),
      },
      select: { id: true, name: true, lamnaPlusProjectId: true },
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
    await projects.remove(user.orgId, user.id, req.params.id!);
    res.status(204).end();
  })
);

export default router;
