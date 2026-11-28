import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams, validateQuery } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import {
  STATION_KINDS,
  claimQueueItem,
  completeQueueItem,
  listStationQueue,
  parseQueuePayload,
  type StationKind,
} from '../../services/machine-queue.service.js';

const router = Router();
router.use(requireRole('production'));

const KindParam = z.object({
  kind: z.enum(STATION_KINDS),
});

const QueueIdParam = z.object({
  kind: z.enum(STATION_KINDS),
  id: z.string().min(1),
});

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

function parseIfMatch(req: { headers: Record<string, unknown> }): number | undefined {
  const raw = req.headers['if-match'];
  if (typeof raw !== 'string') return undefined;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : undefined;
}

router.get(
  '/:kind/queue',
  validateParams(KindParam),
  validateQuery(ListQuery),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { kind } = KindParam.parse(req.params);
    const { limit } = ListQuery.parse(req.query);
    const items = await listStationQueue(req.user.orgId, kind as StationKind, limit ?? 20);
    res.json({ items });
  })
);

router.post(
  '/:kind/queue/:id/claim',
  validateParams(QueueIdParam),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { kind, id } = QueueIdParam.parse(req.params);
    const row = await claimQueueItem(req.user.orgId, req.user.id, kind, id, parseIfMatch(req),req.user.token);
    res.json({
      id: row.id,
      version: row.version,
      status: row.status,
      stationKind: row.stationKind,
      payload: parseQueuePayload(row.payloadJson),
      claimedAt: row.claimedAt?.toISOString() ?? null,
    });
  })
);

router.post(
  '/:kind/queue/:id/complete',
  validateParams(QueueIdParam),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { kind, id } = QueueIdParam.parse(req.params);
    const row = await completeQueueItem(req.user.orgId, req.user.id, kind, id, parseIfMatch(req),req.user.token);
    res.json({
      id: row.id,
      version: row.version,
      status: row.status,
    });
  })
);

export default router;
