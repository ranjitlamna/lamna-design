import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/tenant.service.js', () => ({
  ensureTenant: vi.fn(async () => undefined),
}));

vi.mock('../services/lamnaplus.service.js', () => ({
  resolveOrgIdFromProfile: vi.fn(async () => null),
}));

import { env } from '../config/env.js';
import { authMiddleware, requireRole } from './auth.js';
import { resolveOrgIdFromProfile } from '../services/lamnaplus.service.js';

function token(payload: Record<string, unknown>): string {
  return jwt.sign(payload, env.JWT_SECRET, { algorithm: env.JWT_ALGORITHM });
}

function run(handler: typeof authMiddleware, authorization: string) {
  const req = { headers: { authorization }, cookies: {} } as Request;
  return new Promise<{ req: Request; err: unknown }>((resolve) => {
    handler(req, {} as Response, (err?: unknown) => resolve({ req, err }));
  });
}

describe('auth role fallback', () => {
  beforeEach(() => {
    vi.mocked(resolveOrgIdFromProfile).mockResolvedValue(null);
  });

  it('gives a token with no roles the designer role, not admin', async () => {
    const { req, err } = await run(
      authMiddleware,
      `Bearer ${token({ userId: 'u-designer', orgId: 'org-1', email: 'd@example.test' })}`
    );
    expect(err).toBeUndefined();
    expect(req.user?.roles).toEqual(['designer']);
    expect(req.user?.orgId).toBe('org-1');
  });

  it('treats an empty role list the same way', async () => {
    const { req, err } = await run(
      authMiddleware,
      `Bearer ${token({ userId: 'u-empty', orgId: 'org-1', roles: [] })}`
    );
    expect(err).toBeUndefined();
    expect(req.user?.roles).toEqual(['designer']);
  });

  it('keeps an explicit admin role', async () => {
    const { req, err } = await run(
      authMiddleware,
      `Bearer ${token({ userId: 'u-admin', orgId: 'org-1', roles: ['admin'] })}`
    );
    expect(err).toBeUndefined();
    expect(req.user?.roles).toEqual(['admin']);
  });

  it('uses a per-user org when the Plus profile has none', async () => {
    const { req, err } = await run(
      authMiddleware,
      `Bearer ${token({ userId: 'u-solo', email: 'solo@example.test' })}`
    );
    expect(err).toBeUndefined();
    expect(req.user?.orgId).toBe('user-u-solo');
    expect(req.user?.roles).toEqual(['designer']);
  });

  it('refuses admin routes for the designer fallback', () => {
    const req = { user: { id: 'u', orgId: 'org-1', roles: ['designer'] } } as Request;
    let seen: unknown;
    requireRole('admin')(req, {} as Response, (err) => {
      seen = err;
    });
    expect(seen).toMatchObject({ status: 403 });
  });
});
