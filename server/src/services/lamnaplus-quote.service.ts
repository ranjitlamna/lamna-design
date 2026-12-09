import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { LamnaPlusError } from './lamnaplus-cutlist.service.js';

/**
 * Phase 0.7 — quote reconciliation bridge (ADR-0001: both quote engines kept).
 *
 * Lamna Design owns its quote math (QuoteRevision); LamnaPlus owns the
 * customer-facing quotation number, Razorpay payment links, and the CRM
 * pipeline. Publishing a Design quote revision creates ONE LamnaPlus
 * `Quotation` per design (stored as `Design.lamnaPlusQuotationId`) and
 * republishing updates that same quotation in place — so the customer always
 * sees a single quotation number per project.
 *
 * All calls forward the designer's JWT so LamnaPlus applies its own org
 * scoping and permissions (`quotation-quotation` create/update).
 */

function baseUrl(): string {
  return env.LAMNAPLUS_API_URL.replace(/\/$/, '');
}

async function request<T = unknown>(
  token: string,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown
): Promise<T> {
  const url = `${baseUrl()}${path.startsWith('/') ? path : '/' + path}`;
  const headers: Record<string, string> = {
    Cookie: `auth_token=${token}`,
    Authorization: `Bearer ${token}`,
    'X-Requested-With': 'XMLHttpRequest',
    Accept: 'application/json',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    logger.warn({ err, url, method }, 'lamnaplus quote request failed (network)');
    throw new LamnaPlusError(502, 'LamnaPlus is unreachable', null);
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!res.ok) {
    const message =
      (parsed as { error?: string })?.error ??
      (parsed as { message?: string })?.message ??
      `LamnaPlus ${method} ${path} -> ${res.status}`;
    throw new LamnaPlusError(res.status, message, parsed);
  }
  return parsed as T;
}

// --- Project → client property resolution ----------------------------------

export interface LpProjectQuoteContext {
  projectName: string;
  clientPropertyId: number | null;
  clientName: string | null;
  clientEmail: string | null;
  clientContact: string | null;
}

export async function getProjectQuoteContext(
  token: string,
  projectId: number
): Promise<LpProjectQuoteContext> {
  const raw = await request<Record<string, unknown>>(token, 'GET', `/projects/${projectId}`);
  const client = (raw?.client ?? null) as {
    name?: string;
    email?: string;
    phone?: string;
  } | null;
  return {
    projectName: String(raw?.name ?? `Project #${projectId}`),
    clientPropertyId: typeof raw?.clientPropertyId === 'number' ? raw.clientPropertyId : null,
    clientName: client?.name ? String(client.name) : null,
    clientEmail: client?.email ? String(client.email) : null,
    clientContact: client?.phone ? String(client.phone) : null,
  };
}

// --- Quotation create / update ----------------------------------------------

export interface PublishQuotationInput {
  quotationName: string;
  grandTotal: number;
  clientPropertyId: number | null;
  clientName?: string | null;
  clientEmail?: string | null;
  clientContact?: string | null;
}

interface LpQuotationRow {
  quotation_id: number;
  quotation_name?: string | null;
  grand_total?: unknown;
  version?: number;
}

/** Create a new LamnaPlus quotation. Falls back to a sample quotation when the
 * project has no client property attached (Plus requires a client otherwise). */
export async function createPlusQuotation(
  token: string,
  input: PublishQuotationInput
): Promise<number> {
  const body: Record<string, unknown> = {
    quotation_name: input.quotationName,
    client_name: input.clientName ?? null,
    email: input.clientEmail ?? null,
    contact: input.clientContact ?? null,
    grand_total: input.grandTotal,
  };
  if (input.clientPropertyId) {
    body.clientPropertyId = input.clientPropertyId;
  } else {
    body.is_sample = true;
  }
  const raw = await request<LpQuotationRow | { quotation?: LpQuotationRow }>(
    token,
    'POST',
    '/quotation/quotations',
    body
  );
  const row = (raw as { quotation?: LpQuotationRow })?.quotation ?? (raw as LpQuotationRow);
  const id = Number(row?.quotation_id);
  if (!Number.isInteger(id) || id < 1) {
    throw new LamnaPlusError(502, 'LamnaPlus did not return a quotation id', raw);
  }
  return id;
}

export async function updatePlusQuotation(
  token: string,
  quotationId: number,
  input: Pick<PublishQuotationInput, 'quotationName' | 'grandTotal'>
): Promise<void> {
  await request(token, 'PUT', `/quotation/quotations/${quotationId}`, {
    quotation_name: input.quotationName,
    grand_total: input.grandTotal,
  });
}

// --- Payment links (Razorpay, owned by LamnaPlus) ----------------------------

export interface LpPaymentLink {
  id: number;
  quotationId: number;
  amount: string | number;
  currency: string;
  shortUrl: string;
  status: string;
  clientPaidAt: string | null;
  createdAt: string;
}

export async function listPlusPaymentLinks(
  token: string,
  quotationId: number
): Promise<LpPaymentLink[]> {
  const raw = await request<{ items?: LpPaymentLink[] }>(
    token,
    'GET',
    `/quotation/quotations/${quotationId}/payment-links`
  );
  return Array.isArray(raw?.items) ? raw.items : [];
}

export async function createPlusPaymentLink(
  token: string,
  quotationId: number,
  input: { amount?: number; description?: string; notes?: string }
): Promise<LpPaymentLink> {
  return request<LpPaymentLink>(token, 'POST', `/quotation/quotations/${quotationId}/payment-links`, {
    amount: input.amount,
    description: input.description,
    notes: input.notes,
  });
}

// --- Acceptance push (anonymous flow, shared-secret auth) --------------------

/**
 * Best-effort push of a customer e-sign acceptance into LamnaPlus. Called from
 * the anonymous public-share accept route, so there is no user JWT — the
 * webhook shared secret (same pair as the Plus→Design channel) authenticates
 * the Design server itself. Fire-and-forget: acceptance is already durably
 * recorded in Design; Plus-side wiring is advisory (CRM notification + audit).
 */
export function pushQuoteAcceptanceToPlus(input: {
  quotationId: number;
  designId: string;
  revision: number | null;
  signerName: string;
  signerEmail: string | null;
  note: string | null;
  digest: string;
}): void {
  const secret = env.LAMNAPLUS_WEBHOOK_SECRET;
  if (!secret) return;
  const url = `${baseUrl()}/integration/design/quote-accepted`;
  void (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Lamna-Webhook-Secret': secret,
        },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        logger.warn({ status: res.status, quotationId: input.quotationId }, 'plus quote-accepted push failed');
      }
    } catch (err) {
      logger.warn({ err }, 'plus quote-accepted push threw');
    }
  })();
}
