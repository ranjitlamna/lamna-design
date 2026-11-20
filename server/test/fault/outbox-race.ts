/**
 * Outbox race harness (R-13).
 *
 * `startOutboxReplicas(n)` loads `n` independent copies of the real
 * `lamnaplus-outbox.service` (fresh module graph each — own worker timer),
 * the same way `n` server replicas would run in production. `db.ts` caches
 * its PrismaClient on `globalThis` outside production, so replicas share one
 * connection pool; queries still run concurrently on separate connections.
 *
 * `holdRowLock()` takes a Postgres `FOR UPDATE` lock on one row from a side
 * transaction. Plain SELECTs still see the row (MVCC) but UPDATEs block, so
 * every replica's poll reads the row as `pending` before any replica can
 * claim it. Releasing the lock lets the claims race deterministically.
 */
import { vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

type OutboxModule = typeof import('../../src/services/lamnaplus-outbox.service.js');

export interface OutboxReplica {
  outbox: OutboxModule;
  prisma: PrismaClient;
}

export async function startOutboxReplicas(n: number): Promise<OutboxReplica[]> {
  const replicas: OutboxReplica[] = [];
  for (let i = 0; i < n; i++) {
    vi.resetModules();
    const outbox = await import('../../src/services/lamnaplus-outbox.service.js');
    const db = await import('../../src/db.js');
    replicas.push({ outbox, prisma: db.prisma as unknown as PrismaClient });
  }
  return replicas;
}

export function stopOutboxReplicas(replicas: OutboxReplica[]): void {
  for (const r of replicas) r.outbox.stopOutboxWorker();
}

export async function holdRowLock(
  prisma: PrismaClient,
  table: string,
  id: string
): Promise<{ release(): Promise<void> }> {
  let releaseGate!: () => void;
  const gate = new Promise<void>((r) => (releaseGate = r));
  let markLocked!: () => void;
  const locked = new Promise<void>((r) => (markLocked = r));
  const tx = prisma.$transaction(
    async (t) => {
      await t.$queryRawUnsafe(`SELECT id FROM "${table}" WHERE id = $1 FOR UPDATE`, id);
      markLocked();
      await gate;
    },
    { maxWait: 5_000, timeout: 30_000 }
  );
  await Promise.race([locked, tx]);
  return {
    async release() {
      releaseGate();
      await tx;
    },
  };
}

/** Number of backends in this database currently blocked on a lock. */
export async function lockWaiters(prisma: PrismaClient): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<Array<{ c: number }>>(
    `SELECT count(*)::int AS c FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`
  );
  return rows[0]?.c ?? 0;
}