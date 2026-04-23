import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { Forbidden, NotFound, BadRequest } from '../../errors.js';
import { verifyShareToken } from '../../services/share.service.js';
import * as designs from '../../services/design.service.js';
import { getBranding } from '../../services/branding.service.js';
import { prisma } from '../../db.js';
import * as notifications from '../../services/notifications.service.js';
import { DesignTourSchema } from '@lamna/types';
import { logOpsEvent, logOpsWarn } from '../../services/observability.service.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });
const DesignTourShareParams = z.object({
  id: z.string().min(1).max(128),
  tourId: z.string().min(1).max(128),
});
const TokenQuery = z.object({ t: z.string().min(8).max(2048) });

/**
 * Tour-only payload: verifies a `scope: tour` token and returns a single tour
 * plus branding — not the full design state.
 */
router.get(
  '/share/designs/:id/tours/:tourId',
  validateParams(DesignTourShareParams),
  validateQuery(TokenQuery),
  asyncHandler(async (req, res) => {
    const params = DesignTourShareParams.parse(req.params);
    const q = TokenQuery.parse(req.query);
    const payload = verifyShareToken(q.t);
    if (!payload) {
      logOpsWarn('share', 'invalid_token', { route: 'tour', designId: params.id });
      throw Forbidden('Invalid or expired share token');
    }
    if (payload.scope !== 'tour') throw Forbidden('This link requires a tour share token');
    if (payload.designId !== params.id) throw Forbidden('Token does not match design');
    if (payload.tourId !== params.tourId) throw Forbidden('Token does not match tour');
    let detail;
    try {
      detail = await designs.getDetail(payload.orgId, payload.designId);
    } catch {
      throw NotFound('Design not found');
    }
    const toursUnknown = (detail.state as { tours?: unknown }).tours;
    const rawTour = Array.isArray(toursUnknown)
      ? toursUnknown.find(
          (t): t is Record<string, unknown> =>
            Boolean(t) &&
            typeof t === 'object' &&
            typeof (t as { id?: unknown }).id === 'string' &&
            (t as { id: string }).id === params.tourId
        )
      : undefined;
    if (!rawTour) throw NotFound('Tour not found');
    const parsed = DesignTourSchema.safeParse(rawTour);
    if (!parsed.success) throw NotFound('Tour not found');
    const branding = await getBranding(payload.orgId);
    res.setHeader('Cache-Control', 'private, max-age=30');
    res.json({
      id: detail.id,
      name: detail.name,
      tour: parsed.data,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
      branding,
    });
  })
);

/**
 * Read-only design payload for share-token bearers. No auth header required;
 * the token itself binds (orgId, designId, expiry, scope) under HMAC.
 *
 * Mounted under /api/v1 BEFORE authMiddleware so anonymous phones can hit it.
 */
router.get(
  '/share/designs/:id',
  validateParams(IdParam),
  validateQuery(TokenQuery),
  asyncHandler(async (req, res) => {
    const q = TokenQuery.parse(req.query);
    const payload = verifyShareToken(q.t);
    if (!payload) {
      logOpsWarn('share', 'invalid_token', { route: 'design', designId: req.params.id });
      throw Forbidden('Invalid or expired share token');
    }
    if (payload.designId !== req.params.id) throw Forbidden('Token does not match design');
    if (payload.scope === 'tour') {
      throw Forbidden('This token is for a design tour only — open the tour share link you were sent');
    }
    let detail;
    try {
      detail = await designs.getDetail(payload.orgId, payload.designId);
    } catch {
      throw NotFound('Design not found');
    }
    const branding = await getBranding(payload.orgId);
    res.setHeader('Cache-Control', 'private, max-age=30');
    res.json({
      id: detail.id,
      name: detail.name,
      currentRevision: detail.currentRevision,
      state: detail.state,
      scope: payload.scope,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
      branding,
    });
  })
);

// ---------------------------------------------------------------------------
// Anonymous acceptance / e-signature (Phase 11 — r2). Token-gated like the
// payload above. Body carries name + (optional) email + signature PNG +
// (optional) revision. We compute a SHA-256 digest over the canonical
// payload so audit trails can be re-verified offline.
// ---------------------------------------------------------------------------

const PNG_PREFIX = 'data:image/png;base64,';
const MAX_PNG_BYTES = 250_000; // ~330 KB base64

const AcceptBody = z.object({
  signerName: z.string().min(1).max(120).trim(),
  signerEmail: z.string().email().max(200).optional(),
  note: z.string().max(2000).optional(),
  /** Either a raw base64 PNG or a data URL — we strip the prefix. */
  signaturePng: z
    .string()
    .min(64)
    .transform((s) => (s.startsWith(PNG_PREFIX) ? s.slice(PNG_PREFIX.length) : s))
    .refine((s) => /^[A-Za-z0-9+/=\r\n]+$/.test(s), 'Signature must be base64-encoded PNG')
    .refine((s) => s.length <= MAX_PNG_BYTES, 'Signature too large'),
  revision: z.coerce.number().int().min(1).optional(),
});

router.post(
  '/share/designs/:id/accept',
  validateParams(IdParam),
  validateQuery(TokenQuery),
  validateBody(AcceptBody),
  asyncHandler(async (req, res) => {
    const q = TokenQuery.parse(req.query);
    const payload = verifyShareToken(q.t);
    if (!payload) {
      logOpsWarn('share', 'invalid_token', { route: 'accept', designId: req.params.id });
      throw Forbidden('Invalid or expired share token');
    }
    if (payload.designId !== req.params.id) throw Forbidden('Token does not match design');
    if (payload.scope === 'tour') throw Forbidden('Tour share tokens cannot be used to accept quotes');
    const body = AcceptBody.parse(req.body);

    let design;
    try {
      design = await designs.getDetail(payload.orgId, payload.designId);
    } catch {
      throw NotFound('Design not found');
    }

    // Optional: verify the revision exists (cheap sanity check).
    if (body.revision !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const exists = await (prisma as any).quoteRevision.findFirst({
        where: { designId: payload.designId, revision: body.revision },
        select: { id: true },
      });
      if (!exists) throw BadRequest('Quote revision does not exist for this design');
    }

    const signedAt = new Date();
    const digestSource = [
      payload.designId,
      body.revision ?? '',
      body.signerName,
      body.signerEmail ?? '',
      body.signaturePng,
      signedAt.toISOString(),
    ].join('|');
    const digest = createHash('sha256').update(digestSource).digest('hex');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).quoteAcceptance.create({
      data: {
        orgId: payload.orgId,
        designId: payload.designId,
        revision: body.revision ?? null,
        signerName: body.signerName,
        signerEmail: body.signerEmail ?? null,
        note: body.note ?? null,
        signaturePng: body.signaturePng,
        digest,
        ipAddress: clientIp(req),
        userAgent: (req.headers['user-agent'] ?? '').toString().slice(0, 400),
        signedAt,
      },
    });

    // Fan out notification to the org so the designer sees a bell ping.
    notifications
      .notifyOrg({
        orgId: payload.orgId,
        kind: 'info',
        title: `Quote accepted by ${body.signerName}`,
        body: body.note ?? `Design "${design.name}" was signed off.`,
        href: `/designs/${payload.designId}`,
        meta: { acceptanceId: row.id, designId: payload.designId, revision: body.revision ?? null, digest },
      })
      .catch(() => undefined);

    logOpsEvent('share', 'quote_accepted', {
      designId: payload.designId,
      acceptanceId: row.id,
      revision: body.revision ?? null,
    });

    res.status(201).json({
      id: row.id,
      digest,
      signedAt: row.signedAt,
    });
  })
);

function clientIp(req: { ip?: string; headers: Record<string, unknown> }): string | null {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) return xff.split(',')[0]!.trim().slice(0, 45);
  return (req.ip ?? null)?.slice(0, 45) ?? null;
}

export default router;
