import { env } from '../config/env.js';
import { logger } from '../logger.js';

/**
 * Resolves the caller's true LamnaPlus `organizationId` by calling
 * LamnaPlus's `/auth/profile` endpoint server-to-server, forwarding the
 * user's `auth_token` cookie. Results are cached per-token for a short TTL
 * so we don't hammer LamnaPlus on every API request.
 *
 * Returns `null` if the upstream call fails or the user has no org — the
 * caller is expected to fall back to a per-user synthetic org id so the
 * app stays usable even when LamnaPlus is unreachable.
 */

interface PlusProfile {
  orgId: string;
  isOrgAdmin: boolean;
}

interface CacheEntry {
  profile: PlusProfile | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<PlusProfile | null>>();

function tokenKey(token: string): string {
  // The JWT itself is the cache key. It already encodes user + iat, and
  // expires naturally when the token rotates. We hash by truncating to
  // keep memory bounded for very long tokens.
  return token.length > 96 ? token.slice(0, 48) + ':' + token.slice(-48) : token;
}

export function invalidateProfileCache(token?: string) {
  if (!token) {
    cache.clear();
    return;
  }
  cache.delete(tokenKey(token));
}

export async function resolveOrgIdFromProfile(token: string): Promise<string | null> {
  return (await resolvePlusProfile(token))?.orgId ?? null;
}

export async function resolvePlusProfile(token: string): Promise<PlusProfile | null> {
  const key = tokenKey(token);
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) return cached.profile;

  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const url = `${env.LAMNAPLUS_API_URL.replace(/\/$/, '')}/auth/profile`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Cookie: `auth_token=${token}`,
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'XMLHttpRequest',
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        logger.warn(
          { status: res.status, url },
          'lamnaplus profile lookup failed'
        );
        return null;
      }
      const body = (await res.json()) as { user?: Record<string, unknown> };
      const u = body?.user;
      if (!u) return null;
      // Prefer `organizationId`; fall back to `organization.id` shape.
      const direct = u.organizationId;
      const nested = (u.organization as { id?: unknown } | undefined)?.id;
      const raw = direct ?? nested;
      if (raw == null) return null;
      const roles: unknown[] = Array.isArray(u.roles) ? u.roles : [];
      return {
        orgId: String(raw),
        isOrgAdmin: u.isOrgSuperAdmin === true || roles.some((role) =>
          typeof role === 'string' && ['super_admin', 'master_admin'].includes(role.toLowerCase())),
      };
    } catch (err) {
      logger.warn({ err }, 'lamnaplus profile lookup threw');
      return null;
    }
  })();

  inflight.set(key, promise);
  try {
    const profile = await promise;
    cache.set(key, { profile, expiresAt: now + env.LAMNAPLUS_PROFILE_TTL_MS });
    return profile;
  } finally {
    inflight.delete(key);
  }
}
