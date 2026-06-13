import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { isShareTokenRevoked } from './share-revocation.service.js';

/**
 * Compact, signed, stateless share tokens for read-only design previews.
 *
 * Format: `<base64url payload>.<base64url hmac-sha256>` where payload is either
 *   `<orgId>|<designId>|<expiryEpochSeconds>|<scope>` with scope `preview` | `ar`, or
 *   `<orgId>|<designId>|<expiryEpochSeconds>|tour|<tourId>` for tour-only shares.
 *
 * We deliberately don't use JWT to keep the token short enough to QR-encode at
 * low error correction, and to avoid pulling in a JWT lib for a one-purpose
 * signature. The signature derives from `JWT_SECRET` so rotating the secret
 * invalidates all outstanding share links — the same property the rest of the
 * auth surface enjoys.
 */
export type ShareScope = 'preview' | 'ar' | 'tour';

export interface SharePayload {
  orgId: string;
  designId: string;
  exp: number;
  scope: ShareScope;
  /** Set when `scope === 'tour'` — token is valid only for this tour id. */
  tourId?: string;
}

const b64uEncode = (buf: Buffer): string =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const b64uDecode = (s: string): Buffer => {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
};

function sign(payload: string): string {
  return b64uEncode(createHmac('sha256', env.JWT_SECRET).update(payload).digest());
}

export function createShareToken(
  payload: Omit<SharePayload, 'exp'> & { ttlSeconds?: number }
): string {
  const ttl = payload.ttlSeconds ?? 60 * 60 * 24 * 14; // 14 days
  const exp = Math.floor(Date.now() / 1000) + ttl;
  let body: string;
  if (payload.scope === 'tour') {
    if (!payload.tourId?.trim()) {
      throw new Error('tourId is required for tour share tokens');
    }
    body = `${payload.orgId}|${payload.designId}|${exp}|tour|${payload.tourId.trim()}`;
  } else {
    body = `${payload.orgId}|${payload.designId}|${exp}|${payload.scope}`;
  }
  const encoded = b64uEncode(Buffer.from(body, 'utf8'));
  return `${encoded}.${sign(encoded)}`;
}

export function verifyShareToken(token: string): SharePayload | null {
  const idx = token.indexOf('.');
  if (idx < 1 || idx === token.length - 1) return null;
  const encoded = token.slice(0, idx);
  const givenSig = token.slice(idx + 1);
  const expectedSig = sign(encoded);
  // Constant-time comparison to avoid timing oracles.
  const a = Buffer.from(givenSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let body: string;
  try {
    body = b64uDecode(encoded).toString('utf8');
  } catch {
    return null;
  }
  const parts = body.split('|');
  if (parts.length === 5 && parts[3] === 'tour') {
    const [orgId, designId, expStr, , tourId] = parts as [string, string, string, string, string];
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
    if (!tourId) return null;
    return { orgId, designId, exp, scope: 'tour' as const, tourId };
  }
  if (parts.length !== 4) return null;
  const [orgId, designId, expStr, scope] = parts as [string, string, string, string];
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  if (scope !== 'preview' && scope !== 'ar') return null;
  return { orgId, designId, exp, scope: scope as 'preview' | 'ar' };
}

/** Verify signature + expiry + revocation denylist (async for DB check). */
export async function verifyShareTokenActive(token: string): Promise<SharePayload | null> {
  const payload = verifyShareToken(token);
  if (!payload) return null;
  if (await isShareTokenRevoked(token)) return null;
  return payload;
}
