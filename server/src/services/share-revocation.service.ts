import { createHash } from 'node:crypto';
import { prisma } from '../db.js';

export function hashShareToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function revokeShareToken(
  orgId: string,
  designId: string,
  token: string,
  expiresAt: Date
): Promise<void> {
  const tokenHash = hashShareToken(token);
  await prisma.shareTokenRevocation.upsert({
    where: { tokenHash },
    create: { orgId, designId, tokenHash, expiresAt },
    update: { expiresAt },
  });
}

export async function isShareTokenRevoked(token: string): Promise<boolean> {
  const tokenHash = hashShareToken(token);
  const row = await prisma.shareTokenRevocation.findUnique({ where: { tokenHash } });
  return !!row;
}
