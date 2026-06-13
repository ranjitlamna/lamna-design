import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import type { QuoteRuleNode } from '@lamna/parametric';

export interface QuoteLine {
  label: string;
  material: string;
  thickness: number;
  areaSqm: number;
  ratePerSqm: number;
  materialSubtotal: number;
  edgeMetres: number;
  edgeSubtotal: number;
  subtotal: number;
}

export interface QuoteAddon {
  label: string;
  category?: string;
  amount?: number;
  qty?: number;
  unitPrice?: number;
}

export interface AppliedAddon extends QuoteAddon {
  amount: number;
  source: string;
}

export interface QuoteRule {
  id: string;
  label: string;
  category?: string;
  when:
    | { kind: 'always' }
    | { kind: 'materialPresent'; material: string }
    | { kind: 'materialAreaAbove'; material: string; sqm: number }
    | { kind: 'totalAreaAbove'; sqm: number }
    | { kind: 'totalAreaBelow'; sqm: number }
    | { kind: 'rowCountAbove'; count: number };
  amount?: number;
  perSqm?: number;
  pctOfSubtotal?: number;
  /** Quote DSL v3 — formula expression evaluated server-side. */
  formula?: string;
}

export interface QuoteSummary {
  currency: string;
  lines: QuoteLine[];
  rawSubtotal: number;
  overheadPct: number;
  overheadAmount: number;
  marginPct: number;
  marginAmount: number;
  addons: AppliedAddon[];
  addonsSubtotal: number;
  taxableSubtotal: number;
  taxPct: number;
  taxLabel: string;
  taxAmount: number;
  total: number;
  /** Phase 11 — r6 — multi-currency totals derived from FX rates. */
  conversions?: Array<{
    currency: string;
    fxRate: number;
    total: number;
    rawSubtotal: number;
    taxAmount: number;
    asOf?: string;
    source?: string;
  }>;
}

export interface QuoteResponse {
  designId: string;
  designName: string;
  generatedAt: string;
  rooms: Array<{ id: string; name?: string; moduleCount: number }>;
  summary: QuoteSummary;
  rows: unknown[];
}

export interface QuoteParams {
  overheadPct?: number;
  marginPct?: number;
  taxPct?: number;
  region?: string;
  spaceId?: string;
  materials?: Record<string, number>;
  edges?: Record<string, number>;
  currency?: string;
  addons?: QuoteAddon[];
  rules?: QuoteRule[];
  /** Comma-separated currency codes for multi-currency display. */
  displayCurrencies?: string[];
  /** Nested quote rules (AND/OR groups). */
  ruleNodes?: QuoteRuleNode[];
  /** Passed to server for catalog matrix pricing on modules with `catalogItemId`. */
  catalogChannel?: string;
  catalogRegion?: string;
  catalogPriceField?: string;
  /** BI-C3 / BI-W11 — explicit org sales channel; sets list pricing + default currency. */
  salesChannelId?: string;
}

export function useQuote(designId: string | undefined | null, params: QuoteParams) {
  // Stable cache key independent of object identity.
  const key = useMemo(
    () => [
      'quote',
      designId,
      params.overheadPct ?? null,
      params.marginPct ?? null,
      params.taxPct ?? null,
      params.region ?? null,
      params.spaceId ?? null,
      params.currency ?? null,
      JSON.stringify(params.materials ?? {}),
      JSON.stringify(params.edges ?? {}),
      JSON.stringify(params.addons ?? []),
      JSON.stringify(params.rules ?? []),
      JSON.stringify(params.ruleNodes ?? []),
      (params.displayCurrencies ?? []).join(','),
      params.catalogChannel ?? '',
      params.catalogRegion ?? '',
      params.catalogPriceField ?? '',
      params.salesChannelId ?? '',
    ],
    [designId, params]
  );
  return useQuery({
    queryKey: key,
    enabled: !!designId,
    queryFn: async () => {
      const res = await designApi.get<QuoteResponse>(`/designs/${designId}/quote`, {
        params: {
          overheadPct: params.overheadPct,
          marginPct: params.marginPct,
          taxPct: params.taxPct,
          region: params.region,
          spaceId: params.spaceId,
          currency: params.currency,
          materials: params.materials ? JSON.stringify(params.materials) : undefined,
          edges: params.edges ? JSON.stringify(params.edges) : undefined,
          addons: params.addons && params.addons.length ? JSON.stringify(params.addons) : undefined,
          rules: params.rules && params.rules.length ? JSON.stringify(params.rules) : undefined,
          ruleNodes: params.ruleNodes && params.ruleNodes.length ? JSON.stringify(params.ruleNodes) : undefined,
          display:
            params.displayCurrencies && params.displayCurrencies.length
              ? params.displayCurrencies.join(',')
              : undefined,
          catalogChannel: params.catalogChannel?.trim() || undefined,
          catalogRegion: params.catalogRegion?.trim() || undefined,
          catalogPriceField: params.catalogPriceField?.trim() || undefined,
          salesChannelId: params.salesChannelId?.trim() || undefined,
        },
      });
      return res.data;
    },
    staleTime: 15_000,
  });
}

export interface QuoteRevisionRow {
  id: string;
  revision: number;
  label: string | null;
  authorId: string;
  createdAt: string;
  total: number | null;
  currency: string;
}

export function useQuoteRevisions(designId: string | undefined | null) {
  return useQuery({
    queryKey: ['quote-revisions', designId],
    enabled: !!designId,
    queryFn: async () => {
      const res = await designApi.get<{ items: QuoteRevisionRow[] }>(`/designs/${designId}/quotes`);
      return res.data.items;
    },
    staleTime: 30_000,
  });
}

export function useSaveQuoteRevision(designId: string | undefined | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { label?: string; inputs: QuoteParams }) => {
      if (!designId) throw new Error('No design');
      const res = await designApi.post<QuoteRevisionRow>(`/designs/${designId}/quote/save`, input);
      return res.data;
    },
    onSuccess: () => {
      if (designId) qc.invalidateQueries({ queryKey: ['quote-revisions', designId] });
    },
  });
}

export interface QuoteDiff {
  from: { revision: number; label: string | null; summary: QuoteSummary };
  to: { revision: number; label: string | null; summary: QuoteSummary };
  delta: { rawSubtotal: number; addonsSubtotal: number; taxAmount: number; total: number };
  lineDeltas: Array<{ label: string; from: number; to: number; delta: number }>;
}

export function useQuoteDiff(designId: string | undefined | null, from?: number, to?: number) {
  return useQuery({
    queryKey: ['quote-diff', designId, from, to],
    enabled: !!designId && !!from && !!to && from !== to,
    queryFn: async () => {
      const res = await designApi.get<QuoteDiff>(`/designs/${designId}/quotes/diff`, {
        params: { from, to },
      });
      return res.data;
    },
  });
}

// ---------------------------------------------------------------------------
// Payment loop (Phase 11 — r7). The server mints a fake checkout session and
// drives status forward on each poll. Real provider hooks plug in by
// swapping the backing route — the client surface stays stable.
// ---------------------------------------------------------------------------

export interface PaymentSession {
  sessionId: string;
  designId: string;
  revision: number;
  amount: number;
  currency: string;
  checkoutUrl: string;
  /** `mock` until a real payment provider is wired on the server. */
  provider?: 'mock';
  status: 'pending' | 'processing' | 'paid' | 'cancelled';
  createdAt: string;
  pollCount: number;
}

export function useCreatePaymentLink(designId: string | undefined | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (revision: number) => {
      if (!designId) throw new Error('No design');
      const res = await designApi.post<PaymentSession>(
        `/designs/${designId}/quotes/${revision}/payment-link`,
        {}
      );
      return res.data;
    },
    onSuccess: (s) => {
      if (designId) {
        qc.setQueryData(['payment-session', designId, s.sessionId], s);
      }
    },
  });
}

export function usePaymentSession(
  designId: string | undefined | null,
  sessionId: string | undefined | null
) {
  return useQuery({
    queryKey: ['payment-session', designId, sessionId],
    enabled: !!designId && !!sessionId,
    queryFn: async () => {
      const res = await designApi.get<PaymentSession>(
        `/designs/${designId}/payments/${sessionId}`
      );
      return res.data;
    },
    refetchInterval: (q) => {
      const data = q.state.data as PaymentSession | undefined;
      if (!data) return 2000;
      if (data.status === 'paid' || data.status === 'cancelled') return false;
      return 2000;
    },
  });
}

// ---------------------------------------------------------------------------
// Phase 0.7 — quote reconciliation with LamnaPlus. Publishing a saved revision
// creates/updates the ONE customer-facing LamnaPlus quotation for this design;
// Razorpay payment links are minted in LamnaPlus and proxied here.
// ---------------------------------------------------------------------------

export interface PlusQuotePublishResult {
  quotationId: number;
  action: 'created' | 'updated';
  total: number;
  revision: number;
}

export function usePublishQuoteToPlus(designId: string | undefined | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (revision: number) => {
      if (!designId) throw new Error('No design');
      const res = await designApi.post<PlusQuotePublishResult>('/lamnaplus/quotes/publish', {
        designId,
        revision,
      });
      return res.data;
    },
    onSuccess: () => {
      if (designId) qc.invalidateQueries({ queryKey: ['plus-payment-links', designId] });
    },
  });
}

export interface PlusPaymentLink {
  id: number;
  quotationId: number;
  amount: string | number;
  currency: string;
  shortUrl: string;
  status: string;
  clientPaidAt: string | null;
  createdAt: string;
}

export function usePlusPaymentLinks(designId: string | undefined | null, enabled = true) {
  return useQuery({
    queryKey: ['plus-payment-links', designId],
    enabled: !!designId && enabled,
    retry: false,
    queryFn: async () => {
      const res = await designApi.get<{ quotationId: number; items: PlusPaymentLink[] }>(
        '/lamnaplus/quotes/payment-links',
        { params: { designId } }
      );
      return res.data;
    },
    staleTime: 30_000,
  });
}

export function useCreatePlusPaymentLink(designId: string | undefined | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { amount?: number; description?: string } = {}) => {
      if (!designId) throw new Error('No design');
      const res = await designApi.post<PlusPaymentLink>('/lamnaplus/quotes/payment-links', {
        designId,
        ...input,
      });
      return res.data;
    },
    onSuccess: () => {
      if (designId) qc.invalidateQueries({ queryKey: ['plus-payment-links', designId] });
    },
  });
}

export function quotePdfUrl(designId: string, params: QuoteParams): string {
  const qs = new URLSearchParams();
  if (params.overheadPct !== undefined) qs.set('overheadPct', String(params.overheadPct));
  if (params.marginPct !== undefined) qs.set('marginPct', String(params.marginPct));
  if (params.taxPct !== undefined) qs.set('taxPct', String(params.taxPct));
  if (params.region) qs.set('region', params.region);
  if (params.spaceId) qs.set('spaceId', params.spaceId);
  if (params.currency) qs.set('currency', params.currency);
  if (params.materials) qs.set('materials', JSON.stringify(params.materials));
  if (params.edges) qs.set('edges', JSON.stringify(params.edges));
  if (params.addons && params.addons.length) qs.set('addons', JSON.stringify(params.addons));
  if (params.rules && params.rules.length) qs.set('rules', JSON.stringify(params.rules));
  if (params.displayCurrencies && params.displayCurrencies.length)
    qs.set('display', params.displayCurrencies.join(','));
  if (params.catalogChannel?.trim()) qs.set('catalogChannel', params.catalogChannel.trim());
  if (params.catalogRegion?.trim()) qs.set('catalogRegion', params.catalogRegion.trim());
  if (params.catalogPriceField?.trim()) qs.set('catalogPriceField', params.catalogPriceField.trim());
  const base = (designApi.defaults.baseURL ?? '').replace(/\/$/, '');
  return `${base}/designs/${designId}/quote.pdf?${qs.toString()}`;
}
