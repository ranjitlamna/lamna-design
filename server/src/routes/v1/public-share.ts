import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { Forbidden, NotFound, BadRequest } from '../../errors.js';
import { verifyShareTokenActive } from '../../services/share.service.js';
import * as designs from '../../services/design.service.js';
import { getBranding } from '../../services/branding.service.js';
import { prisma } from '../../db.js';
import * as notifications from '../../services/notifications.service.js';
import { DesignTourSchema } from '@lamna/types';
import { buildQuote, type QuoteResponse } from '../../services/quote.service.js';
import {
  findFirstBakedGlbPath,
  readGlbFileIfExists,
  siblingUsdzPath,
} from '../../services/ar-share-assets.service.js';
import { logOpsEvent, logOpsWarn } from '../../services/observability.service.js';
import { pushQuoteAcceptanceToPlus } from '../../services/lamnaplus-quote.service.js';
import { sanitizeSignatureSvg } from '@lamna/api-client';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });
const DesignTourShareParams = z.object({
  id: z.string().min(1).max(128),
  tourId: z.string().min(1).max(128),
});
const TokenQuery = z.object({ t: z.string().min(8).max(2048) });
const LabelVerifyQuery = z.object({ atRevision: z.coerce.number().int().min(0) });

/**
 * BI-Doc3 — light-weight read-only check for "was this label printed at or before rev N?".
 * No org secret; only returns non-secret metadata for a valid design id.
 */
router.get(
  '/public/label-verify/:id',
  validateParams(IdParam),
  validateQuery(LabelVerifyQuery),
  asyncHandler(async (req, res) => {
    const { atRevision } = LabelVerifyQuery.parse(req.query);
    const d = await prisma.design.findFirst({
      where: { id: req.params.id! },
      select: { name: true, orgId: true, currentVersion: { select: { id: true, revision: true } } },
    });
    if (!d) throw NotFound('Design not found');
    const currentRevision = d.currentVersion?.revision ?? 0;
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({
      designName: d.name,
      atRevision,
      currentRevision,
      currentVersionId: d.currentVersion?.id ?? null,
      isStale: currentRevision > atRevision,
    });
  })
);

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
    const payload = await verifyShareTokenActive(q.t);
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
    const payload = await verifyShareTokenActive(q.t);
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

/**
 * Read-only quote summary for the share link (no auth). Used by `/share/:id/quote`.
 */
router.get(
  '/share/designs/:id/quote',
  validateParams(IdParam),
  validateQuery(TokenQuery),
  asyncHandler(async (req, res) => {
    const q = TokenQuery.parse(req.query);
    const payload = await verifyShareTokenActive(q.t);
    if (!payload) {
      logOpsWarn('share', 'invalid_token', { route: 'quote', designId: req.params.id });
      throw Forbidden('Invalid or expired share token');
    }
    if (payload.designId !== req.params.id) throw Forbidden('Token does not match design');
    if (payload.scope === 'tour') throw Forbidden('Tour share tokens cannot be used for quote preview');
    const quote: QuoteResponse = await buildQuote(payload.orgId, payload.designId, {});
    const detail = await designs.getDetail(payload.orgId, payload.designId);
    const branding = await getBranding(payload.orgId);
    res.setHeader('Cache-Control', 'private, max-age=15');
    res.json({
      designId: detail.id,
      name: detail.name,
      currentRevision: detail.currentRevision,
      generatedAt: quote.generatedAt,
      salesChannel: quote.salesChannel ?? null,
      summary: quote.summary,
      rooms: quote.rooms,
      branding,
    });
  })
);

/**
 * BI-V3 — AR: token-gated download of a baked design `.glb` (first room) for
 * `<model-viewer>` and Scene Viewer. iOS can use a parallel `.usdz` when
 * the bake worker has placed it next to the glb.
 */
async function verifyArShareToken(
  t: string,
  designId: string
): Promise<{ orgId: string; designId: string; scope: string }> {
  const payload = await verifyShareTokenActive(t);
  if (!payload) {
    logOpsWarn('share', 'invalid_token', { route: 'ar', designId });
    throw Forbidden('Invalid or expired share token');
  }
  if (payload.designId !== designId) throw Forbidden('Token does not match design');
  if (payload.scope !== 'tour' && payload.scope !== 'preview') {
    throw Forbidden('This token cannot be used for AR');
  }
  return payload;
}

router.get(
  '/share/designs/:id/ar.glb',
  validateParams(IdParam),
  validateQuery(TokenQuery),
  asyncHandler(async (req, res) => {
    const q = TokenQuery.parse(req.query);
    const ctx = await verifyArShareToken(q.t, req.params.id!);
    const detail = await designs.getDetail(ctx.orgId, ctx.designId);
    const glb = findFirstBakedGlbPath(detail.state);
    if (!glb) throw NotFound('No baked .glb available for this design');
    const buf = await readGlbFileIfExists(glb);
    if (!buf) throw NotFound('Baked file missing on disk');
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
  })
);

router.get(
  '/share/designs/:id/ar.usdz',
  validateParams(IdParam),
  validateQuery(TokenQuery),
  asyncHandler(async (req, res) => {
    const q = TokenQuery.parse(req.query);
    const p = await verifyArShareToken(q.t, req.params.id!);
    const detail = await designs.getDetail(p.orgId, p.designId);
    const glb = findFirstBakedGlbPath(detail.state);
    if (!glb) throw NotFound('No baked .glb available for this design');
    const usdzP = siblingUsdzPath(glb);
    const buf = await readGlbFileIfExists(usdzP);
    if (!buf) throw NotFound('USDZ not available — use .glb with model-viewer');
    res.setHeader('Content-Type', 'model/vnd.usdz+zip');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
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
const MAX_SVG_CHARS = 120_000;

const RawAcceptBody = z.object({
  signerName: z.string().min(1).max(120).trim(),
  signerEmail: z.string().email().max(200).optional(),
  note: z.string().max(2000).optional(),
  /** Raw base64 PNG or data-URL; optional if `signatureSvg` is sent. */
  signaturePng: z.string().max(MAX_PNG_BYTES * 2).optional(),
  /** Inline SVG (stroke path capture). */
  signatureSvg: z.string().max(MAX_SVG_CHARS).optional(),
  revision: z.coerce.number().int().min(1).optional(),
});

const AcceptBody = RawAcceptBody.refine(
  (b) =>
    (b.signaturePng != null && b.signaturePng.length >= 64) ||
    (b.signatureSvg != null && b.signatureSvg.trim().length > 8),
  { message: 'Provide signaturePng and/or signatureSvg' }
);

router.post(
  '/share/designs/:id/accept',
  validateParams(IdParam),
  validateQuery(TokenQuery),
  validateBody(AcceptBody),
  asyncHandler(async (req, res) => {
    const q = TokenQuery.parse(req.query);
    const payload = await verifyShareTokenActive(q.t);
    if (!payload) {
      logOpsWarn('share', 'invalid_token', { route: 'accept', designId: req.params.id });
      throw Forbidden('Invalid or expired share token');
    }
    if (payload.designId !== req.params.id) throw Forbidden('Token does not match design');
    if (payload.scope === 'tour') throw Forbidden('Tour share tokens cannot be used to accept quotes');
    const raw = AcceptBody.parse(req.body);
    let signaturePng: string | null = null;
    if (raw.signaturePng) {
      const s = raw.signaturePng.startsWith(PNG_PREFIX) ? raw.signaturePng.slice(PNG_PREFIX.length) : raw.signaturePng;
      if (s.length < 64) throw BadRequest('signaturePng is too small');
      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(s)) throw BadRequest('Signature must be base64-encoded PNG');
      if (s.length > MAX_PNG_BYTES) throw BadRequest('Signature too large');
      signaturePng = s;
    }
    const signatureSvg = raw.signatureSvg?.trim()
      ? sanitizeSignatureSvg(raw.signatureSvg)
      : null;
    if (!signaturePng && !signatureSvg) throw BadRequest('Valid signaturePng and/or signatureSvg required');
    const body = { ...raw, signaturePng, signatureSvg };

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
      signaturePng ?? '',
      signatureSvg ?? '',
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
        signaturePng: signaturePng,
        signatureSvg: signatureSvg,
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

    // Phase 0.7 — relay the acceptance to LamnaPlus when the quote was
    // published there (best-effort; the QuoteAcceptance row is authoritative).
    {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = await (prisma as any).design.findUnique({
        where: { id: payload.designId },
        select: { lamnaPlusQuotationId: true },
      });
      const qid = Number(d?.lamnaPlusQuotationId);
      if (Number.isInteger(qid) && qid >= 1) {
        pushQuoteAcceptanceToPlus({
          quotationId: qid,
          designId: payload.designId,
          revision: body.revision ?? null,
          signerName: body.signerName,
          signerEmail: body.signerEmail ?? null,
          note: body.note ?? null,
          digest,
        });
      }
    }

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
