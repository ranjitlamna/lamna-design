/**
 * Design templates (Phase 12 — 2026-05-07).
 *
 * A template is a regular `Design` row with `isTemplate = true`. We expose a
 * dedicated REST surface so the gallery / "Start from template" picker
 * doesn't have to filter the project list client-side. Mutations:
 *
 *  - GET    /design-templates                — list
 *  - POST   /design-templates                — create from existing design
 *  - PATCH  /design-templates/:id            — edit metadata (name, desc, thumb)
 *  - DELETE /design-templates/:id            — soft delete (clears the flag)
 *  - POST   /design-templates/:id/clone      — instantiate as a new design
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import { prisma } from '../../db.js';
import * as designs from '../../services/design.service.js';
import { newId } from '@lamna/parametric';
import { requireRole } from '../../middleware/auth.js';
import * as audit from '../../services/audit.service.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });

const CreateTemplateBody = z.object({
  /** Existing design to snapshot. */
  sourceDesignId: z.string().min(1).max(128),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  thumbnailUrl: z.string().max(200_000).optional(),
});

const PatchTemplateBody = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  thumbnailUrl: z.string().max(200_000).optional(),
});

const CloneBody = z.object({
  name: z.string().min(1).max(200),
  projectId: z.string().min(1).max(128).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = await (prisma as any).design.findMany({
      where: { orgId: user.orgId, isTemplate: true },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        templateDescription: true,
        templateThumbUrl: true,
        updatedAt: true,
        createdAt: true,
      },
    });
    res.json({
      items: items.map(
        (t: {
          id: string;
          name: string;
          templateDescription: string | null;
          templateThumbUrl: string | null;
          updatedAt: Date;
          createdAt: Date;
        }) => ({
          id: t.id,
          name: t.name,
          description: t.templateDescription,
          thumbnailUrl: t.templateThumbUrl,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString(),
        })
      ),
    });
  })
);

router.post(
  '/',
  requireRole('designer'),
  validateBody(CreateTemplateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateTemplateBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const src = await (prisma as any).design.findFirst({
      where: { id: body.sourceDesignId, orgId: user.orgId },
      include: { currentVersion: true },
    });
    if (!src || !src.currentVersion) {
      res.status(404).json({ error: 'Source design not found or has no current version' });
      return;
    }
    // Snapshot: clone the design row + current version into a new design with
    // isTemplate = true. Versions remain immutable.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const created = await (prisma as any).$transaction(async (tx: any) => {
      const tmpl = await tx.design.create({
        data: {
          id: newId('tmpl'),
          orgId: user.orgId,
          name: body.name,
          isTemplate: true,
          ...(body.description !== undefined ? { templateDescription: body.description } : {}),
          ...(body.thumbnailUrl !== undefined ? { templateThumbUrl: body.thumbnailUrl } : {}),
        },
      });
      const ver = await tx.designVersion.create({
        data: {
          id: newId('ver'),
          designId: tmpl.id,
          revision: 1,
          state: src.currentVersion.state,
          authorId: user.id,
          message: `Snapshot from design ${src.id}`,
        },
      });
      await tx.design.update({
        where: { id: tmpl.id },
        data: { currentVersionId: ver.id },
      });
      return tmpl;
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design_template.create',
      subjectType: 'Design',
      subjectId: created.id,
      meta: { sourceDesignId: body.sourceDesignId },
    });
    res.status(201).json({
      id: created.id,
      name: created.name,
      description: created.templateDescription,
      thumbnailUrl: created.templateThumbUrl,
    });
  })
);

router.patch(
  '/:id',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(PatchTemplateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchTemplateBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.updateMany({
      where: { id: req.params.id, orgId: user.orgId, isTemplate: true },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { templateDescription: body.description } : {}),
        ...(body.thumbnailUrl !== undefined ? { templateThumbUrl: body.thumbnailUrl } : {}),
      },
    });
    if (updated.count === 0) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design_template.update',
      subjectType: 'Design',
      subjectId: req.params.id!,
      meta: body,
    });
    res.status(204).end();
  })
);

router.delete(
  '/:id',
  requireRole('admin'),
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // Soft-delete: just clear the template flag so the row keeps its history.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).design.updateMany({
      where: { id: req.params.id, orgId: user.orgId, isTemplate: true },
      data: { isTemplate: false },
    });
    if (updated.count === 0) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design_template.delete',
      subjectType: 'Design',
      subjectId: req.params.id!,
    });
    res.status(204).end();
  })
);

router.post(
  '/:id/clone',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(CloneBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CloneBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tmpl = await (prisma as any).design.findFirst({
      where: { id: req.params.id, orgId: user.orgId, isTemplate: true },
      include: { currentVersion: true },
    });
    if (!tmpl || !tmpl.currentVersion) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    // Use the regular service so listeners (audit log, LamnaPlus) fire.
    const detail = await designs.create(user.orgId, user.id, {
      name: body.name,
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
      // The service expects a `state` blob — we hand it the template's
      // current version state verbatim.
      state: JSON.parse(tmpl.currentVersion.state),
    } as Parameters<typeof designs.create>[2], user.token);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design_template.clone',
      subjectType: 'Design',
      subjectId: detail.id,
      meta: { templateId: tmpl.id },
    });
    res.status(201).json(detail);
  })
);

export default router;
