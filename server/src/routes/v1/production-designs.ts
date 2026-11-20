import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import {
  listProductionDesigns,
  verifyPublishProductionDesign,
} from '../../services/production-design.service.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

const ListQuery = z.object({
  status: z.enum(['pending', 'verified']).optional(),
});

const VerifyBody = z.object({
  force: z.boolean().optional(),
  workOrderId: z.string().min(1).max(128).optional(),
});

router.get(
  '/',
  requireRole('production'),
  validateQuery(ListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ListQuery.parse(req.query);
    const items = await listProductionDesigns(user.orgId, { status: q.status });
    res.json({ items });
  })
);

router.post(
  '/:id/verify-publish',
  requireRole('production'),
  validateParams(IdParam),
  validateBody(VerifyBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = VerifyBody.parse(req.body);
    const result = await verifyPublishProductionDesign(user.orgId, user.id, req.params.id!, body);
    res.status(201).json(result);
  })
);

export default router;
