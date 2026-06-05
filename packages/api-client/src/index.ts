/**
 * Tiny fetch helpers for Lamna design + share APIs (web + mobile).
 */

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
