import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';

export interface AuditEntry {
  orgId: string;
  actorId: string;
  action: string;
  subjectType: string;
  subjectId: string;
  meta?: unknown;
}

export async function record(entry: AuditEntry, tx?: Prisma.TransactionClient) {
  const client = tx ?? prisma;
  await client.auditLog.create({
    data: {
      orgId: entry.orgId,
      actorId: entry.actorId,
      action: entry.action,
      subjectType: entry.subjectType,
      subjectId: entry.subjectId,
      meta: entry.meta ? JSON.stringify(entry.meta) : null,
    },
  });
}
