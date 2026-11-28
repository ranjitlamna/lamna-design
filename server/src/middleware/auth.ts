import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { JwtPayloadSchema, type Role } from '@lamna/types';
import { env } from '../config/env.js';
import { Forbidden, Unauthorized } from '../errors.js';
import { resolveOrgIdFromProfile } from '../services/lamnaplus.service.js';
import { ensureTenant } from '../services/tenant.service.js';
import { isLamnaApiKey } from '../lib/apiKeyCrypto.js';
import { apiKeyAllowsMethod, resolveApiKeyToken } from '../services/api-key.service.js';

/**
 * Server-side request user. The shared `AuthUser` schema treats `orgId` /
 * `roles` as optional so it can absorb sparse LamnaPlus JWT payloads, but the
 * `authMiddleware` below always synthesizes both. Routes can therefore rely
 * on these being defined at request time.
 */
export interface RequestUser {
  id: string;
  orgId: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  roles: Role[];
  /** Raw JWT used to authenticate this request — forwarded server-to-server
   * to LamnaPlus when we proxy cutlist / project lookups on behalf of the user. */
  token?: string;
  /** Set when auth was `Bearer lmk_…` (X1). */
  apiKeyId?: string;
  apiKeyScopes?: string[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface Request {
      user?: RequestUser;
    }
  }
}

const ROLE_RANK: Record<Role, number> = {
  member: 0,
  production: 1,
  designer: 2,
  admin: 3,
  owner: 4,
};

/**
 * Extract a JWT from either:
 *  1. `Authorization: Bearer <token>` (legacy / programmatic clients)
 *  2. `Cookie: auth_token=<token>` (LamnaPlus default - HttpOnly)
 */
function extractToken(req: Parameters<RequestHandler>[0]): string | null {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.replace(/^Bearer\s+/i, '').trim();
  if (bearer) return bearer;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cookies = (req as any).cookies as Record<string, string> | undefined;
  return cookies?.auth_token ?? null;
}

export const authMiddleware: RequestHandler = async (req, _res, next) => {
  try {
    const token = extractToken(req);
    if (!token) throw Unauthorized('Access token required');

    if (isLamnaApiKey(token)) {
      const resolved = await resolveApiKeyToken(token);
      if (!resolved) throw Unauthorized('Invalid API key');
      req.user = {
        id: resolved.userId,
        orgId: resolved.orgId,
        email: resolved.email,
        roles: resolved.roles,
        apiKeyId: resolved.apiKeyId,
        apiKeyScopes: resolved.scopes,
      };
      await ensureTenant(req.user);
      return next();
    }

    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [env.JWT_ALGORITHM],
    });
    const payload = JwtPayloadSchema.parse(decoded);

    // Resolve true tenant: LamnaPlus tokens don't carry orgId, so we ask
    // LamnaPlus's /auth/profile (cached). Falling back to a per-user synthetic
    // org keeps the app usable when LamnaPlus is unreachable, but in steady
    // state every signed-in user lands on their real LamnaPlus organization
    // so org-mates share projects and designs.
    let orgId = payload.orgId;
    if (!orgId) {
      orgId = (await resolveOrgIdFromProfile(token)) ?? undefined;
    }
    if (!orgId) orgId = `user-${payload.userId}`;

    req.user = {
      id: payload.userId,
      orgId,
      email: payload.email,
      phone: payload.phone,
      roles: (payload.roles && payload.roles.length > 0 ? payload.roles : ['designer']) as Role[],
      // Stash raw token so downstream services (LamnaPlus REST forwarder) can
      // make server-to-server calls on behalf of this user without having to
      // re-extract from headers.
      token,
    };

    // Lazily mirror the LamnaPlus org+user into our DB so foreign keys
    // (Design.orgId, DesignVersion.authorId, etc.) always resolve. Cached
    // in-process so this is a no-op after the first request per user.
    await ensureTenant(req.user);

    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) return next(Unauthorized('Token expired'));
    if (err instanceof jwt.JsonWebTokenError) return next(Unauthorized('Invalid token'));
    next(err);
  }
};

export function requireRole(min: Role): RequestHandler {
  const required = ROLE_RANK[min];
  return (req, _res, next) => {
    const user = req.user;
    if (!user) return next(Unauthorized());
    const roles = user.roles ?? ['member'];
    const max = Math.max(0, ...roles.map((r) => ROLE_RANK[r] ?? 0));
    if (max < required) return next(Forbidden(`Requires role: ${min}`));
    next();
  };
}

export const requireApiKeyScope: RequestHandler = (req, _res, next) => {
  const scopes = req.user?.apiKeyScopes;
  if (!scopes) return next();
  if (!apiKeyAllowsMethod(scopes, req.method)) {
    return next(Forbidden('API key lacks write scope'));
  }
  next();
};
