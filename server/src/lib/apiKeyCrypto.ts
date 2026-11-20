import { createHash, randomBytes } from 'node:crypto';

export const API_KEY_PREFIX = 'lmk_';

export function hashApiKey(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function prefixFromRawKey(raw: string): string {
  return raw.slice(0, 12);
}

/** Mint a one-time plaintext key. Store only the hash. */
export function mintApiKey(): { raw: string; prefix: string; keyHash: string } {
  const raw = `${API_KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
  return { raw, prefix: prefixFromRawKey(raw), keyHash: hashApiKey(raw) };
}

export function isLamnaApiKey(token: string): boolean {
  return token.startsWith(API_KEY_PREFIX);
}
