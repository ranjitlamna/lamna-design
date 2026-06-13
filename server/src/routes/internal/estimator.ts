import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { estimatorAuthMiddleware } from '../../middleware/estimator-auth.js';
import { prisma } from '../../db.js';
import * as designService from '../../services/design.service.js';
import {
  buildDesignStateFromEstimator,
  type CabinetLineInput,
  type EstimatorStateV1,
} from '../../services/estimator-bridge.service.js';

const router = Router();
router.use(estimatorAuthMiddleware);

const CabinetLineSchema = z.object({
  moduleName: z.string().min(1).max(200),
  quantity: z.coerce.number().int().min(0).max(50),
  roomLabel: z.string().max(200).optional(),
});

const CreateBody = z.object({
  drawingId: z.coerce.number().int().min(1).optional(),
  state: z.record(z.unknown()),
  cabinetLines: z.array(CabinetLineSchema).max(100).optional(),
  name: z.string().min(1).max(200).optional(),
});

router.post(
  '/designs',
  validateBody(CreateBody),
  asyncHandler(async (req, res) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const orgId = (req as any).estimatorOrgId as string;
    const body = CreateBody.parse(req.body);

    // Per-org system actor — a single shared actor row would have its orgId
    // reassigned by every calling org (cross-tenant churn on the User FK).
    const actorId = `system:estimator-bridge:${orgId}`;

    await prisma.org.upsert({
      where: { id: orgId },
      update: {},
      create: { id: orgId, name: orgId },
    });
    await prisma.user.upsert({
      where: { id: actorId },
      update: {},
      create: { id: actorId, orgId, roles: 'admin', fullName: 'Estimator Bridge' },
    });

    const state = buildDesignStateFromEstimator(body.state as EstimatorStateV1, {
      drawingId: body.drawingId,
      cabinetLines: body.cabinetLines as CabinetLineInput[] | undefined,
    });
    const title =
      body.name ??
      (body.drawingId != null ? `Estimator drawing #${body.drawingId}` : state.designName);

    const created = await designService.create(orgId, actorId, {
      name: title,
      state,
    });

    res.status(201).json({
      id: created.id,
      designId: created.id,
      name: created.name,
      moduleCount: state.rooms.reduce((n, r) => n + r.modules.length, 0),
    });
  })
);

export default router;
