import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { Unauthorized, NotFound, BadRequest } from '../../errors.js';
import { buildQuote, type QuoteRequest } from '../../services/quote.service.js';
import { renderQuotePdf } from '../../services/quote-pdf.service.js';
import * as audit from '../../services/audit.service.js';
import * as designs from '../../services/design.service.js';
import { getBranding } from '../../services/branding.service.js';
import { prisma } from '../../db.js';
import { scheduleWebhookDeliveries } from '../../services/webhook-delivery.service.js';
import { logOpsEvent } from '../../services/observability.service.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });

const RatesQuery = z.object({
  spaceId: z.string().optional(),
  overheadPct: z.coerce.number().min(0).max(1).optional(),
  marginPct: z.coerce.number().min(0).max(1).optional(),
  taxPct: z.coerce.number().min(0).max(1).optional(),
  region: z.string().min(1).max(16).optional(),
  currency: z.string().min(3).max(8).optional(),
  /** Catalog sales channel for matrix pricing (optional). */
  catalogChannel: z.string().min(1).max(64).optional(),
  /** Catalog region for matrix pricing (optional). */
  catalogRegion: z.string().min(1).max(64).optional(),
  /** BI-C3 — explicit sales channel id (wins over catalogChannel slug when resolving). */
  salesChannelId: z.string().min(1).max(128).optional(),
  /** Tertiary price axis inside a channel (e.g. list / dealer / msp). */
  catalogPriceField: z.string().min(1).max(64).optional(),
  /** JSON-encoded `Record<string, number>` overrides for material rates. */
  materials: z.string().optional(),
  /** JSON-encoded `Record<string, number>` overrides for edge rates. */
  edges: z.string().optional(),
  /** JSON-encoded `QuoteAddon[]`. */
  addons: z.string().optional(),
  /** JSON-encoded `QuoteRule[]`. */
  rules: z.string().optional(),
  /** JSON-encoded `QuoteRuleNode[]` (nested quote rule tree). */
  ruleNodes: z.string().optional(),
  /** Comma-separated currency codes for multi-currency display (USD,AED). */
  display: z.string().optional(),
  /** JSON-encoded {@link FxRateTable} override. */
  fx: z.string().optional(),
});

function parseJson<T>(s: string | undefined): T | undefined {
  if (!s) return undefined;
  try {
    const parsed = JSON.parse(s);
    return parsed as T;
  } catch {
    return undefined;
  }
}

function parseQuery(q: z.infer<typeof RatesQuery>): QuoteRequest {
  const out: QuoteRequest = {
    spaceId: q.spaceId,
    overheadPct: q.overheadPct,
    marginPct: q.marginPct,
    taxPct: q.taxPct,
    region: q.region,
    currency: q.currency,
  };
  const mats = parseJson<Record<string, number>>(q.materials);
  if (mats) out.materials = mats;
  const edges = parseJson<Record<string, number>>(q.edges);
  if (edges) out.edges = edges;
  const addons = parseJson<QuoteRequest['addons']>(q.addons);
  if (Array.isArray(addons)) out.addons = addons;
  const rules = parseJson<QuoteRequest['rules']>(q.rules);
  if (Array.isArray(rules)) out.rules = rules;
  const ruleNodes = parseJson<QuoteRequest['ruleNodes']>(q.ruleNodes);
  if (Array.isArray(ruleNodes)) out.ruleNodes = ruleNodes as QuoteRequest['ruleNodes'];
  if (q.display) {
    const codes = q.display
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (codes.length > 0) out.displayCurrencies = codes;
  }
  const fx = parseJson<QuoteRequest['fx']>(q.fx);
  if (fx && typeof fx === 'object' && fx.base && fx.rates) out.fx = fx;
  if (q.catalogChannel) out.catalogChannel = q.catalogChannel;
  if (q.catalogRegion) out.catalogRegion = q.catalogRegion;
  if (q.catalogPriceField) out.catalogPriceField = q.catalogPriceField;
  if (q.salesChannelId) out.salesChannelId = q.salesChannelId;
  return out;
}

router.get(
  '/:id/quote',
  validateParams(IdParam),
  validateQuery(RatesQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const quote = await buildQuote(user.orgId, req.params.id!, parseQuery(RatesQuery.parse(req.query)), {
      plusToken: user.token,
    });
    res.json(quote);
  })
);

router.get(
  '/:id/quote.pdf',
  validateParams(IdParam),
  validateQuery(RatesQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const quote = await buildQuote(user.orgId, req.params.id!, parseQuery(RatesQuery.parse(req.query)), {
      plusToken: user.token,
    });
    const bytes = await renderQuotePdf(quote);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="quote-${quote.designName.replace(/[^a-zA-Z0-9-_]+/g, '_').slice(0, 60)}.pdf"`
    );
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'quote.export_pdf',
      subjectType: 'Design',
      subjectId: req.params.id!,
      meta: { total: quote.summary.total, currency: quote.summary.currency },
    });
    res.end(Buffer.from(bytes));
  })
);

// ---------------------------------------------------------------------------
// Quote revisions (Phase 11). Persists a snapshot of the quote inputs +
// payload so we can list, diff, and re-export without recomputation.
// ---------------------------------------------------------------------------

const SaveBody = z.object({
  label: z.string().max(120).optional(),
  // Re-uses the same shape as RatesQuery, but as a typed body so consumers
  // don't have to URL-encode large material override tables.
  inputs: z
    .object({
      spaceId: z.string().optional(),
      overheadPct: z.number().min(0).max(1).optional(),
      marginPct: z.number().min(0).max(1).optional(),
      taxPct: z.number().min(0).max(1).optional(),
      region: z.string().max(16).optional(),
      currency: z.string().min(3).max(8).optional(),
      salesChannelId: z.string().min(1).max(128).optional(),
      catalogChannel: z.string().min(1).max(64).optional(),
      catalogRegion: z.string().min(1).max(64).optional(),
      catalogPriceField: z.string().min(1).max(64).optional(),
      displayCurrencies: z.array(z.string().min(3).max(8)).max(12).optional(),
      materials: z.record(z.string(), z.number()).optional(),
      edges: z.record(z.string(), z.number()).optional(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      addons: z.array(z.any()).optional() as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rules: z.array(z.any()).optional() as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ruleNodes: z.array(z.any()).optional() as any,
    })
    .default({}),
});

router.post(
  '/:id/quote/save',
  validateParams(IdParam),
  validateBody(SaveBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = SaveBody.parse(req.body);
    const inputs = body.inputs as QuoteRequest;
    const quote = await buildQuote(user.orgId, req.params.id!, inputs, { plusToken: user.token });

    // Phase 11 — r4: snapshot the design state + branding alongside the
    // quote so a saved revision can be re-rendered or shared months later
    // even if the design has since been modified or branding changed.
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const branding = await getBranding(user.orgId).catch(() => undefined);
    const frozen = {
      designVersion: detail.currentRevision ?? null,
      designName: detail.name,
      state: detail.state,
      branding: branding ?? null,
      // Bump when the snapshot shape changes so loaders can adapt.
      schema: 1 as const,
    };

    // Compute next revision number for this design.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const last = await (prisma as any).quoteRevision.findFirst({
      where: { designId: req.params.id! },
      orderBy: { revision: 'desc' },
      select: { revision: true },
    });
    const nextRev = (last?.revision ?? 0) + 1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const saved = await (prisma as any).quoteRevision.create({
      data: {
        orgId: user.orgId,
        designId: req.params.id!,
        revision: nextRev,
        label: body.label ?? null,
        authorId: user.id,
        payload: JSON.stringify({ inputs, quote, frozen }),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'quote.save_revision',
      subjectType: 'Design',
      subjectId: req.params.id!,
      meta: { revision: nextRev, total: quote.summary.total, label: body.label ?? null },
    });
    const revPayload = {
      designId: req.params.id,
      revision: nextRev,
      total: quote.summary.total,
      currency: quote.summary.currency,
    };
    void scheduleWebhookDeliveries(user.orgId, 'quote.saved', revPayload);
    void scheduleWebhookDeliveries(user.orgId, 'quote.revision.sent', revPayload);
    logOpsEvent('quote', 'revision_saved', {
      designId: req.params.id!,
      revision: nextRev,
      total: quote.summary.total,
    });
    res.status(201).json({
      id: saved.id,
      revision: saved.revision,
      label: saved.label,
      createdAt: saved.createdAt,
      total: quote.summary.total,
      currency: quote.summary.currency,
    });
  })
);

router.get(
  '/:id/quotes',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = await (prisma as any).quoteRevision.findMany({
      where: { designId: req.params.id!, orgId: user.orgId },
      orderBy: { revision: 'desc' },
      select: { id: true, revision: true, label: true, authorId: true, createdAt: true, payload: true },
    });
    res.json({
      items: items.map((i: { id: string; revision: number; label: string | null; authorId: string; createdAt: Date; payload: string }) => {
        let total: number | null = null;
        let currency = 'INR';
        try {
          const p = JSON.parse(i.payload);
          total = p?.quote?.summary?.total ?? null;
          currency = p?.quote?.summary?.currency ?? 'INR';
        } catch {
          // payload corrupted; surface revision but no total
        }
        return {
          id: i.id,
          revision: i.revision,
          label: i.label,
          authorId: i.authorId,
          createdAt: i.createdAt,
          total,
          currency,
        };
      }),
    });
  })
);

router.get(
  '/:id/quotes/:revision',
  validateParams(IdParam.extend({ revision: z.coerce.number().int().min(1) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).quoteRevision.findFirst({
      where: { designId: req.params.id!, orgId: user.orgId, revision: Number(req.params.revision) },
    });
    if (!row) throw NotFound('Quote revision not found');
    let parsed: { inputs?: unknown; quote?: unknown } = {};
    try {
      parsed = JSON.parse(row.payload);
    } catch {
      throw BadRequest('Saved revision payload is corrupted');
    }
    res.json({
      id: row.id,
      revision: row.revision,
      label: row.label,
      authorId: row.authorId,
      createdAt: row.createdAt,
      ...parsed,
    });
  })
);

const DiffQuery = z.object({
  from: z.coerce.number().int().min(1),
  to: z.coerce.number().int().min(1),
});

router.get(
  '/:id/quotes/diff',
  validateParams(IdParam),
  validateQuery(DiffQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = DiffQuery.parse(req.query);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await (prisma as any).quoteRevision.findMany({
      where: { designId: req.params.id!, orgId: user.orgId, revision: { in: [q.from, q.to] } },
    });
    if (rows.length !== 2) throw NotFound('One or both revisions not found');
    const a = rows.find((r: { revision: number }) => r.revision === q.from);
    const b = rows.find((r: { revision: number }) => r.revision === q.to);
    const ap = JSON.parse(a.payload);
    const bp = JSON.parse(b.payload);
    const aSum = ap?.quote?.summary;
    const bSum = bp?.quote?.summary;
    res.json({
      from: { revision: a.revision, label: a.label, summary: aSum },
      to: { revision: b.revision, label: b.label, summary: bSum },
      delta: {
        rawSubtotal: round(bSum.rawSubtotal - aSum.rawSubtotal),
        addonsSubtotal: round((bSum.addonsSubtotal ?? 0) - (aSum.addonsSubtotal ?? 0)),
        taxAmount: round(bSum.taxAmount - aSum.taxAmount),
        total: round(bSum.total - aSum.total),
      },
      lineDeltas: diffLines(aSum.lines, bSum.lines),
    });
  })
);

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function diffLines(
  a: Array<{ label: string; subtotal: number }>,
  b: Array<{ label: string; subtotal: number }>
): Array<{ label: string; from: number; to: number; delta: number }> {
  const map = new Map<string, { from: number; to: number }>();
  for (const l of a) map.set(l.label, { from: l.subtotal, to: 0 });
  for (const l of b) {
    const cur = map.get(l.label);
    if (cur) cur.to = l.subtotal;
    else map.set(l.label, { from: 0, to: l.subtotal });
  }
  return Array.from(map.entries())
    .map(([label, v]) => ({ label, from: v.from, to: v.to, delta: round(v.to - v.from) }))
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}

// ---------------------------------------------------------------------------
// Quote acceptances (Phase 11 — r2). Read-only listing for the design owner.
// Acceptances themselves are written via the anonymous public-share route.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Frozen revision preview / re-render (Phase 11 — r4). Returns the snapshot
// of design state captured when the revision was saved. The PDF endpoint
// re-renders the original quote payload (no recomputation) so totals stay
// stable even when material rates or design state evolve.
// ---------------------------------------------------------------------------

router.get(
  '/:id/quotes/:revision/state',
  validateParams(IdParam.extend({ revision: z.coerce.number().int().min(1) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).quoteRevision.findFirst({
      where: { designId: req.params.id!, orgId: user.orgId, revision: Number(req.params.revision) },
    });
    if (!row) throw NotFound('Quote revision not found');
    let parsed: { frozen?: { state?: unknown; designName?: string; branding?: unknown } } = {};
    try {
      parsed = JSON.parse(row.payload);
    } catch {
      throw BadRequest('Saved revision payload is corrupted');
    }
    if (!parsed.frozen) throw NotFound('This revision was saved before frozen-state snapshots existed.');
    res.json({
      revision: row.revision,
      label: row.label,
      createdAt: row.createdAt,
      designName: parsed.frozen.designName,
      state: parsed.frozen.state,
      branding: parsed.frozen.branding ?? null,
    });
  })
);

router.get(
  '/:id/quotes/:revision/quote.pdf',
  validateParams(IdParam.extend({ revision: z.coerce.number().int().min(1) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).quoteRevision.findFirst({
      where: { designId: req.params.id!, orgId: user.orgId, revision: Number(req.params.revision) },
    });
    if (!row) throw NotFound('Quote revision not found');
    const parsed = JSON.parse(row.payload) as { quote?: Parameters<typeof renderQuotePdf>[0] };
    if (!parsed.quote) throw BadRequest('Saved revision payload is corrupted');
    const bytes = await renderQuotePdf(parsed.quote);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="quote-rev${row.revision}-${parsed.quote.designName.replace(/[^a-zA-Z0-9-_]+/g, '_').slice(0, 50)}.pdf"`
    );
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'quote.export_revision_pdf',
      subjectType: 'Design',
      subjectId: req.params.id!,
      meta: { revision: row.revision },
    });
    res.end(Buffer.from(bytes));
  })
);

router.get(
  '/:id/acceptances',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = await (prisma as any).quoteAcceptance.findMany({
      where: { designId: req.params.id!, orgId: user.orgId },
      orderBy: { signedAt: 'desc' },
      select: {
        id: true,
        revision: true,
        signerName: true,
        signerEmail: true,
        note: true,
        digest: true,
        ipAddress: true,
        signedAt: true,
      },
    });
    res.json({ items });
  })
);

router.get(
  '/:id/acceptances/:acceptanceId/signature.png',
  validateParams(IdParam.extend({ acceptanceId: z.string().min(1).max(64) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).quoteAcceptance.findFirst({
      where: { id: req.params.acceptanceId!, designId: req.params.id!, orgId: user.orgId },
      select: { signaturePng: true },
    });
    if (!row) throw NotFound('Acceptance not found');
    if (!row.signaturePng) throw NotFound('No PNG signature on file for this acceptance');
    const png = Buffer.from(row.signaturePng, 'base64');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', String(png.length));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(png);
  })
);

// ---------------------------------------------------------------------------
// Payment loop (Phase 11 — r7). Stub provider that mints a deterministic
// fake checkout URL so the front-end can demo the customer-pays flow without
// a real Stripe / Razorpay key. Status transitions through `pending →
// processing → paid` with each GET to mimic a webhook arriving in the
// background. Replace `mintPaymentSession` + `pollPaymentSession` with a
// real provider when the integration ships.
// ---------------------------------------------------------------------------

interface PaymentSession {
  sessionId: string;
  designId: string;
  revision: number;
  amount: number;
  currency: string;
  checkoutUrl: string;
  /** `mock` until a real Stripe/Razorpay adapter ships. */
  provider: 'mock';
  status: 'pending' | 'processing' | 'paid' | 'cancelled';
  createdAt: Date;
  pollCount: number;
}

const PAYMENT_SESSIONS = new Map<string, PaymentSession>();

function mintPaymentSession(designId: string, revision: number, amount: number, currency: string): PaymentSession {
  const sessionId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const session: PaymentSession = {
    sessionId,
    designId,
    revision,
    amount,
    currency,
    checkoutUrl: `https://pay.lamna.test/checkout/${sessionId}`,
    provider: 'mock',
    status: 'pending',
    createdAt: new Date(),
    pollCount: 0,
  };
  PAYMENT_SESSIONS.set(sessionId, session);
  return session;
}

function pollPaymentSession(sessionId: string): PaymentSession | null {
  const s = PAYMENT_SESSIONS.get(sessionId);
  if (!s) return null;
  s.pollCount += 1;
  if (s.status === 'pending' && s.pollCount >= 1) s.status = 'processing';
  if (s.status === 'processing' && s.pollCount >= 3) s.status = 'paid';
  return s;
}

router.post(
  '/:id/quotes/:revision/payment-link',
  validateParams(IdParam.extend({ revision: z.coerce.number().int().min(1) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).quoteRevision.findFirst({
      where: { designId: req.params.id!, orgId: user.orgId, revision: Number(req.params.revision) },
    });
    if (!row) throw NotFound('Quote revision not found');
    let parsed: { quote?: { summary?: { total?: number; currency?: string } } } = {};
    try {
      parsed = JSON.parse(row.payload);
    } catch {
      throw BadRequest('Saved revision payload is corrupted');
    }
    const total = parsed.quote?.summary?.total ?? 0;
    const currency = parsed.quote?.summary?.currency ?? 'INR';
    if (total <= 0) throw BadRequest('Quote total must be positive to mint a payment link');
    const session = mintPaymentSession(req.params.id!, row.revision, total, currency);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'quote.payment_link_created',
      subjectType: 'Design',
      subjectId: req.params.id!,
      meta: { revision: row.revision, sessionId: session.sessionId, amount: total, currency },
    });
    res.status(201).json(session);
  })
);

router.get(
  '/:id/payments/:sessionId',
  validateParams(IdParam.extend({ sessionId: z.string().min(1).max(64) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const session = pollPaymentSession(req.params.sessionId!);
    if (!session) throw NotFound('Payment session not found');
    if (session.designId !== req.params.id) throw NotFound('Payment session not found for this design');
    res.json(session);
  })
);

export default router;
