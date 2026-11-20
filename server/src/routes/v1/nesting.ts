import { Router } from 'express';
import { z } from 'zod';
import { CutlistRowSchema } from '@lamna/types';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { HttpError, Unauthorized } from '../../errors.js';
import { env } from '../../config/env.js';
import { logger } from '../../logger.js';

/**
 * Panel nesting — proxy to the canonical lamnaplus optimizer service
 * (ADR-0001 / Phase 0.4). The algorithm runtime lives ONLY in lamnaplus
 * (`POST /api/optimizer/nest`); this route forwards the caller's LamnaPlus
 * JWT and relays the result. The web client keeps a local preview fallback
 * via the shared `@lamna/cutlist-engine` package when this route is
 * unavailable (see `web/src/hooks/useNesting.ts`).
 */
const router = Router();

const BoardSchema = z.object({
  material: z.string().min(1).max(120),
  thick: z.number().positive().max(1000),
  width: z.number().positive().max(100_000),
  length: z.number().positive().max(100_000),
  kerf: z.number().nonnegative().max(50).optional(),
});

const NestRequestSchema = z.object({
  rows: z.array(CutlistRowSchema).min(1).max(5000),
  boards: z.array(BoardSchema).min(1).max(50),
  /** Optional optimizer algorithm (default maxrects-bssf@1). */
  algorithm: z.string().max(64).optional(),
  /** Saw machine mode — LamnaPlus runs maxrects-guillotine@1 for beam-saw or panel-saw. */
  machine: z.enum(['beam-saw', 'panel-saw', 'cnc-router']).optional(),
});

/** @internal — upstream POST body (machine forwarded verbatim when set). */
export function buildNestUpstreamBody(input: z.infer<typeof NestRequestSchema>) {
  const { rows, boards, machine, algorithm } = input;
  return {
    rows,
    boards,
    ...(machine ? { machine } : {}),
    ...(algorithm ? { algorithm } : {}),
  };
}

export { NestRequestSchema };

/** Headers required by LamnaPlus CSRF gate on state-changing routes. */
export function buildNestUpstreamHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    Cookie: `auth_token=${token}`,
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
}

function extractToken(req: { headers: Record<string, unknown>; cookies?: Record<string, string> }): string | null {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const bearer = authHeader?.replace(/^Bearer\s+/i, '').trim();
  if (bearer) return bearer;
  return req.cookies?.auth_token ?? null;
}

router.post(
  '/',
  validateBody(NestRequestSchema),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const token = extractToken(req as never);
    if (!token) throw Unauthorized();
    const { rows, boards, algorithm, machine } = NestRequestSchema.parse(req.body);

    const url = new URL(`${env.LAMNAPLUS_API_URL.replace(/\/$/, '')}/optimizer/nest`);
    if (algorithm) url.searchParams.set('algorithm', algorithm);
    if (machine) url.searchParams.set('machine', machine);
    let upstream: Response;
    try {
      upstream = await fetch(url.toString(), {
        method: 'POST',
        headers: buildNestUpstreamHeaders(token),
        body: JSON.stringify(buildNestUpstreamBody({ rows, boards, machine })),
      });
    } catch (err) {
      logger.warn({ err, url }, 'LamnaPlus optimizer unreachable');
      throw new HttpError(
        503,
        'LAMNAPLUS_UNREACHABLE',
        'Nesting service (LamnaPlus optimizer) is unreachable. Try again shortly.'
      );
    }

    const body = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;
    if (!upstream.ok) {
      const message =
        (body && typeof body.error === 'string' && body.error) || 'Nesting service rejected the request';
      if (upstream.status >= 400 && upstream.status < 500) {
        throw new HttpError(upstream.status, 'NESTING_REJECTED', message);
      }
      logger.warn({ status: upstream.status, url }, 'LamnaPlus optimizer error');
      throw new HttpError(502, 'LAMNAPLUS_OPTIMIZER_ERROR', message);
    }
    res.json(body);
  })
);

export default router;
