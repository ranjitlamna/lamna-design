import { Router } from 'express';
import { z } from 'zod';
import { CreateCustomModuleRequestSchema } from '@lamna/types';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import * as svc from '../../services/custom-module.service.js';
import { Unauthorized } from '../../errors.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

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
  validateBody(CreateCustomModuleRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateCustomModuleRequestSchema.parse(req.body);
    const created = await svc.create(user.orgId, user.id, body);
    res.status(201).json(created);
  })
);

const PublishBody = z.object({ customModuleId: z.string().min(1).max(128) });

router.post(
  '/publish-to-org-catalog',
  validateBody(PublishBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PublishBody.parse(req.body);
    const out = await svc.publishToOrgCatalog(user.orgId, user.id, body.customModuleId);
    res.status(201).json(out);
  })
);

router.delete(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    await svc.remove(user.orgId, user.id, req.params.id!);
    res.status(204).end();
  })
);

export default router;
