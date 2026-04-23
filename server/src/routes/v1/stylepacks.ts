import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { Unauthorized, BadRequest, NotFound } from '../../errors.js';
import * as stylepacks from '../../services/stylepacks.service.js';
import * as audit from '../../services/audit.service.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await stylepacks.listStylepacks(user.orgId);
    res.json({ items });
  })
);

const ApplyParam = z.object({ id: z.string().min(1).max(128) });
const ApplyBody = z.object({ stylepackId: z.string().min(1).max(64) });

router.post(
  '/designs/:id/apply',
  validateParams(ApplyParam),
  validateBody(ApplyBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = ApplyBody.parse(req.body);
    try {
      const result = await stylepacks.applyStylepack(user.orgId, user.id, req.params.id!, body.stylepackId);
      await audit.record({
        orgId: user.orgId,
        actorId: user.id,
        action: 'stylepack.apply',
        subjectType: 'Design',
        subjectId: req.params.id!,
        meta: { stylepackId: body.stylepackId, ...result.result },
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to apply stylepack';
      throw BadRequest(message);
    }
  })
);

// ---------------------------------------------------------------------------
// Admin CRUD (Phase 11 — q2). Editor + admin roles can manage org packs.
// ---------------------------------------------------------------------------

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

const DecorPlacement = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  kind: z.enum(['plant', 'vase', 'frame', 'rug', 'lamp', 'book-stack', 'cushion']),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  width: z.number().min(10).max(20000).optional(),
  depth: z.number().min(10).max(20000).optional(),
  height: z.number().min(1).max(20000).optional(),
  anchor: z.enum(['floor-corner', 'surface-top', 'wall-center']),
});

const PackPayload = z.object({
  description: z.string().max(400),
  swatch: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .or(z.string().url()),
  wallPaint: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  floor: z
    .object({
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      tileWidth: z.number().int().min(50).max(5000),
      tileHeight: z.number().int().min(50).max(5000),
      grout: z.number().min(0).max(20),
    })
    .optional(),
  cabinetMaterial: z.string().max(80).optional(),
  lighting: z
    .object({
      hdri: z.string().max(120).optional(),
      daylightHour: z.number().min(0).max(23).optional(),
      lightsOn: z.boolean().optional(),
    })
    .optional(),
  decor: z.array(DecorPlacement).max(40).optional(),
});

const UpsertBody = z.object({
  slug: z.string().regex(SLUG_RE, 'lowercase letters, digits and dashes (3-64 chars)').min(3).max(64),
  name: z.string().min(1).max(80),
  payload: PackPayload,
  isHidden: z.boolean().optional(),
});

router.post(
  '/',
  requireRole('designer'),
  validateBody(UpsertBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = UpsertBody.parse(req.body);
    const pack = await stylepacks.upsertOrgStylepack(user.orgId, user.id, body);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'stylepack.upsert',
      subjectType: 'Stylepack',
      subjectId: body.slug,
      meta: { name: body.name, hidden: body.isHidden ?? false },
    });
    res.status(201).json({ stylepack: pack });
  })
);

const SlugParam = z.object({ slug: z.string().regex(SLUG_RE) });

router.delete(
  '/:slug',
  requireRole('designer'),
  validateParams(SlugParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const ok = await stylepacks.deleteOrgStylepack(user.orgId, req.params.slug!);
    if (!ok) throw NotFound('No org stylepack with that slug');
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'stylepack.delete',
      subjectType: 'Stylepack',
      subjectId: req.params.slug!,
    });
    res.json({ deleted: true });
  })
);

export default router;
