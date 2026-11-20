/**
 * Tiny fetch helpers for Lamna design + share APIs (web + mobile).
 */

export {
  buildSignatureSvgFromStrokes,
  sanitizeSignatureSvg,
  sanitizeStrokePoints,
} from './signatureSvg.js';

export {
  createGeneratedClient,
  GENERATED_OPENAPI_PATHS,
  type GeneratedClient,
  type GeneratedOpenApiPath,
} from './generated.js';

export { exampleGeneratedClient } from './sdk.example.js';

export { parseLamnaDeepLink } from './deepLinks.js';

export {
  createLamnaClient,
  runLocalNest,
  TRUESHAPE_ALGORITHM_ID,
  type LamnaClient,
  type LamnaClientOptions,
  type NestRequest,
  type NestingRunResult,
  type NestingMachine,
} from './client.js';

const jsonHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' } as const;

export async function listDesigns(designApiBase: string, bearerToken: string) {
  const res = await fetch(`${designApiBase.replace(/\/$/, '')}/designs?limit=50`, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  return res.json() as Promise<{ items?: Array<{ id: string; name: string }> }>;
}

export async function createShareToken(
  designApiBase: string,
  bearerToken: string,
  designId: string,
  body: { scope: 'preview' } | { scope: 'tour'; tourId: string }
) {
  const res = await fetch(
    `${designApiBase.replace(/\/$/, '')}/share/designs/${encodeURIComponent(designId)}`,
    {
      method: 'POST',
      headers: { ...jsonHeaders, Authorization: `Bearer ${bearerToken}`, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    }
  );
  return res.json() as Promise<{ token?: string }>;
}

export function sharePreviewUrl(webOrigin: string, designId: string, shareToken: string) {
  const b = webOrigin.replace(/\/$/, '');
  return `${b}/share/${encodeURIComponent(designId)}?t=${encodeURIComponent(shareToken)}`;
}

export function shareQuoteUrl(webOrigin: string, designId: string, shareToken: string) {
  const b = webOrigin.replace(/\/$/, '');
  return `${b}/share/${encodeURIComponent(designId)}/quote?t=${encodeURIComponent(shareToken)}`;
}

export async function postShareAcceptance(
  designApiBase: string,
  designId: string,
  shareToken: string,
  body: {
    signerName: string;
    signerEmail?: string;
    note?: string;
    signaturePng?: string;
    signatureSvg?: string;
    revision?: number;
  }
) {
  const res = await fetch(
    `${designApiBase.replace(/\/$/, '')}/share/designs/${encodeURIComponent(designId)}/accept?t=${encodeURIComponent(shareToken)}`,
    {
      method: 'POST',
      headers: { ...jsonHeaders, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    }
  );
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data: json };
}

export interface AssetPackSummary {
  id: string;
  name: string;
  vendor: string;
  description: string;
  category: string;
  itemCount: number;
  approxSizeMb?: number;
  subscribed: boolean;
}

export async function listAssetPacks(designApiBase: string, bearerToken: string) {
  const res = await fetch(`${designApiBase.replace(/\/$/, '')}/asset-packs`, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  return res.json() as Promise<{ items?: AssetPackSummary[] }>;
}

export async function getAssetPackSubscriptions(designApiBase: string, bearerToken: string) {
  const res = await fetch(`${designApiBase.replace(/\/$/, '')}/asset-packs/subscriptions`, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  return res.json() as Promise<{ subscribed?: string[] }>;
}

export async function subscribeAssetPack(
  designApiBase: string,
  bearerToken: string,
  packId: string
) {
  const res = await fetch(
    `${designApiBase.replace(/\/$/, '')}/asset-packs/${encodeURIComponent(packId)}/subscribe`,
    {
      method: 'POST',
      headers: { ...jsonHeaders, Authorization: `Bearer ${bearerToken}` },
    }
  );
  return res.json() as Promise<{ ok?: boolean; subscribed?: string[] }>;
}

export async function unsubscribeAssetPack(
  designApiBase: string,
  bearerToken: string,
  packId: string
) {
  const res = await fetch(
    `${designApiBase.replace(/\/$/, '')}/asset-packs/${encodeURIComponent(packId)}/subscribe`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearerToken}` },
    }
  );
  return res.json() as Promise<{ ok?: boolean; subscribed?: string[] }>;
}

export async function postAiAssist(
  designApiBase: string,
  bearerToken: string,
  body: {
    action: 'sketch_to_walls' | 'auto_layout_kitchen' | 'auto_quote_draft';
    designId?: string;
    payload?: Record<string, unknown>;
  }
) {
  const res = await fetch(`${designApiBase.replace(/\/$/, '')}/ai/assist`, {
    method: 'POST',
    headers: { ...jsonHeaders, Authorization: `Bearer ${bearerToken}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data: json };
}

export async function getAiStatus(designApiBase: string, bearerToken: string) {
  const res = await fetch(`${designApiBase.replace(/\/$/, '')}/ai/status`, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  return res.json() as Promise<{ provider?: string; enabled?: boolean; plusProxy?: boolean }>;
}
