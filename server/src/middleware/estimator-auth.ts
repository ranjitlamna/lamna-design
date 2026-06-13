import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';

/**
 * Shared-secret auth for Plus→Design internal routes (estimator bridge).
 * Accepts `Authorization: Bearer <secret>` or `x-lamna-webhook-secret`.
 * Uses the same secret as the Plus webhook channel when configured.
 */
function secretMatches(provided: string | undefined): boolean {
  const expected = env.LAMNAPLUS_WEBHOOK_SECRET;
  if (!expected || !provided) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export const estimatorAuthMiddleware: RequestHandler = (req, res, next) => {
  if (!env.LAMNAPLUS_WEBHOOK_SECRET) {
    res.status(503).json({
      error: { code: 'ESTIMATOR_DISABLED', message: 'LAMNAPLUS_WEBHOOK_SECRET not configured' },
    });
    return;
  }
  const bearer = req.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  const header = req.get('x-lamna-webhook-secret') ?? undefined;
  if (!secretMatches(bearer) && !secretMatches(header)) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid estimator secret' } });
    return;
  }
  const orgHeader = req.get('x-lamna-org-id');
  const orgId = orgHeader?.trim();
  if (!orgId) {
    res.status(400).json({ error: { code: 'MISSING_ORG', message: 'X-Lamna-Org-Id header required' } });
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (req as any).estimatorOrgId = orgId;
  next();
};
