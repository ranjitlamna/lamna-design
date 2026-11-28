import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { Conflict, NotFound, Unauthorized } from '../../errors.js';
import { prisma } from '../../db.js';
import { createHash } from 'node:crypto';
import { factoryDrawingArchiveKey, factoryDrawingIssueId } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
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
  expectedRevision: z.number().int().positive().optional(),
  force: z.boolean().optional(),
  workOrderId: z.string().min(1).max(128).optional(),
});

router.get('/:id/drawing-source', validateParams(IdParam), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const row = await prisma.productionDesign.findFirst({ where: { id: req.params.id, orgId: req.user.orgId },
    select: { designId: true, version: { select: { id: true, revision: true, state: true } } } });
  if (!row) throw NotFound('Production handoff not found');
  if (String(row.version.revision) !== req.query.revision) throw Conflict('The production drawing revision changed.');
  const state = JSON.parse(row.version.state) as DesignState;
  const key = factoryDrawingArchiveKey(row.designId, row.version.revision, state.activeWorkscopeId ?? 'all');
  const issueId = factoryDrawingIssueId(createHash('sha256').update(key).digest());
  const archived = await prisma.drawingIssue.findFirst({ where: { id: issueId, versionId: row.version.id }, select: { id: true } });
  res.set('Cache-Control', 'private, no-store').json({ designId: row.designId, issueId, state: archived ? null : state });
}));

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
