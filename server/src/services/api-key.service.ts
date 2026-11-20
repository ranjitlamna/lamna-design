import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import { hashApiKey, mintApiKey } from '../lib/apiKeyCrypto.js';
import type { ApiKeyPublic, Role } from '@lamna/types';

export type { ApiKeyPublic };

const SCOPES = ['*', 'read', 'write'] as const;
export type ApiKeyScope = (typeof SCOPES)[number];

function parseScopes(raw: string): string[] {
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return ['*'];
    return v.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 32);
  } catch {
    return ['*'];
  }
}

function toPublic(row: {
  id: string;
  name: string;
  prefix: string;
  scopes: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  createdById: string;
}): ApiKeyPublic {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: parseScopes(row.scopes),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    createdById: row.createdById,
  };
}

export function apiKeyAllowsMethod(scopes: string[], method: string): boolean {
  if (scopes.includes('*')) return true;
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return scopes.includes('read') || scopes.includes('write');
  return scopes.includes('write');
}

export async function listApiKeys(orgId: string): Promise<ApiKeyPublic[]> {
  const rows = await prisma.apiKey.findMany({
    where: { orgId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(toPublic);
}

export async function createApiKey(input: {
  orgId: string;
  createdById: string;
  name: string;
  scopes?: string[];
}): Promise<{ key: string } & ApiKeyPublic> {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw BadRequest('Name required');
  const scopes = (input.scopes?.length ? input.scopes : ['*']).filter((s) =>
    (SCOPES as readonly string[]).includes(s)
  );
  if (scopes.length === 0) throw BadRequest('Invalid scopes');
  const minted = mintApiKey();
  const row = await prisma.apiKey.create({
    data: {
      orgId: input.orgId,
      createdById: input.createdById,
      name,
      prefix: minted.prefix,
      keyHash: minted.keyHash,
      scopes: JSON.stringify(scopes),
    },
  });
  return { ...toPublic(row), key: minted.raw };
}

export async function revokeApiKey(orgId: string, id: string): Promise<ApiKeyPublic> {
  const row = await prisma.apiKey.findFirst({ where: { id, orgId } });
  if (!row) throw NotFound('API key not found');
  if (row.revokedAt) return toPublic(row);
  const next = await prisma.apiKey.update({
    where: { id: row.id },
    data: { revokedAt: new Date() },
  });
  return toPublic(next);
}

export async function resolveApiKeyToken(raw: string): Promise<{
  userId: string;
  orgId: string;
  email?: string | null;
  roles: Role[];
  apiKeyId: string;
  scopes: string[];
} | null> {
  const row = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(raw) },
    include: { createdBy: true },
  });
  if (!row || row.revokedAt) return null;
  const roles = (row.createdBy.roles || 'member')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as Role[];
  void prisma.apiKey
    .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);
  return {
    userId: row.createdById,
    orgId: row.orgId,
    email: row.createdBy.email,
    roles: roles.length ? roles : ['member'],
    apiKeyId: row.id,
    scopes: parseScopes(row.scopes),
  };
}
