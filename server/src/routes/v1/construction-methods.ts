import { Router } from 'express';
import { z } from 'zod';
import {
  CreateConstructionMethodRequestSchema,
  ModuleTypeSchema,
  SetConstructionMethodTypeDefaultRequestSchema,
  UpdateConstructionMethodRequestSchema,
} from '@lamna/types';
import { asyncHandler } from '../../middleware/error-handler.js';
import { requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import * as svc from '../../services/construction-method.service.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });
const ModuleTypeParam = z.object({ moduleType: ModuleTypeSchema });

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await svc.listForOrg(user.orgId);
    res.json({ items });
  })
);

router.post(
  '/',
  requireRole('designer'),
  validateBody(CreateConstructionMethodRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateConstructionMethodRequestSchema.parse(req.body);
    const created = await svc.create(user.orgId, user.id, body);
    res.status(201).json(created);
  })
);

router.get(
  '/type-defaults',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await svc.getTypeDefaults(user.orgId);
    res.json({ items });
  })
);

router.put(
  '/type-defaults/:moduleType',
  requireRole('designer'),
  validateParams(ModuleTypeParam),
  validateBody(
    SetConstructionMethodTypeDefaultRequestSchema.pick({ constructionMethodId: true })
  ),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const moduleType = ModuleTypeParam.parse(req.params).moduleType;
    const { constructionMethodId } = SetConstructionMethodTypeDefaultRequestSchema.pick({
      constructionMethodId: true,
    }).parse(req.body);
    const row = await svc.setTypeDefault(user.orgId, user.id, moduleType, constructionMethodId);
    res.json(row);
  })
);

router.delete(
  '/type-defaults/:moduleType',
  requireRole('designer'),
  validateParams(ModuleTypeParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const moduleType = ModuleTypeParam.parse(req.params).moduleType;
    await svc.clearTypeDefault(user.orgId, user.id, moduleType);
    res.status(204).end();
  })
);

router.patch(
  '/:id',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(UpdateConstructionMethodRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = UpdateConstructionMethodRequestSchema.parse(req.body);
    const updated = await svc.update(user.orgId, user.id, req.params.id!, body);
    res.json(updated);
  })
);

router.delete(
  '/:id',
  requireRole('designer'),
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    await svc.remove(user.orgId, user.id, req.params.id!);
    res.status(204).end();
  })
);

export default router;
