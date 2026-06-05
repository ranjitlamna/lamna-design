/**
 * Bake-view endpoint (Phase 12 — 2026-05-07).
 *
 * Triggers a "bake" of a room: the Blender worker pre-bakes lighting + AO
 * into a single `.glb` so the WebXR / standalone-Quest viewer can load the
 * scene in <2 s without runtime shaders. The result URL is recorded on the
 * room (`bakedViewUrl`) by the worker; this endpoint just queues the job.
 *
 * `GET  /api/v1/designs/:id/bake/status` — current bake state per room.
 * `POST /api/v1/designs/:id/bake/:roomId` — enqueue a bake for one room.
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { Unauthorized, BadRequest } from '../../errors.js';
import { prisma } from '../../db.js';
import * as designs from '../../services/design.service.js';
import { createBakeViewJob, enqueueBakeAllRooms } from '../../jobs/bake.js';

const router = Router({ mergeParams: true });

const IdParam = z.object({ id: z.string().min(1).max(128) });
const RoomParam = IdParam.extend({ roomId: z.string().min(1).max(128) });

router.get(
  '/:id/bake/status',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const rooms = (detail.state.rooms ?? []).map((r) => ({
      roomId: r.id,
      name: r.name,
      bakedViewUrl: r.bakedViewUrl ?? null,
      bakedViewAt: r.bakedViewAt ?? null,
    }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const inflight = await (prisma as any).renderJob.findMany({
      where: { orgId: user.orgId, designId: req.params.id, kind: 'bake_view', status: { in: ['queued', 'running'] } },
      select: { id: true, status: true, createdAt: true, error: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    res.json({ rooms, inflight });
  })
);

router.post(
  '/:id/bake/:roomId',
  validateParams(RoomParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const job = await createBakeViewJob({
      orgId: user.orgId,
      designId: req.params.id!,
      roomId: req.params.roomId!,
    });
    res.status(202).json({ jobId: job.id, status: job.status, roomId: req.params.roomId });
  })
);

/**
 * BI-V4 — queue a lighting bake for every room (panorama sources + AR .glb path).
 * Idempotent: creates one new job per room; combine with `GET …/bake/status` to watch progress.
 */
router.post(
  '/:id/bake/all',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { id } = req.params;
    const { count, jobs } = await enqueueBakeAllRooms(user.orgId, id!);
    if (count === 0) {
      throw BadRequest('This design has no rooms to bake.');
    }
    res.status(202).json({ count, jobs });
  })
);

export default router;
