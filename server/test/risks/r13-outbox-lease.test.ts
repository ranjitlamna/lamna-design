/**
 * R-13 — Outbox has no multi-instance lease.
 *
 * One pending `space.create` row is produced by the real route (stub Plus
 * rejects the inline attempt). Then N independent copies of the real outbox
 * worker (`startOutboxWorker`, one per simulated server replica) poll the
 * table. A side transaction holds `FOR UPDATE` on the row until every replica
 * has read it as pending and is blocked claiming it, then lets go. External
 * calls are counted on the stub Plus HTTP server.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const restoreEnv = vi.hoisted(() => {
  const overrides: Record<string, string> = { RATE_LIMIT_MAX: '10000' };
  const saved = Object.fromEntries(Object.keys(overrides).map((k) => [k, process.env[k]]));
  Object.assign(process.env, overrides);
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
});

import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db.js';
import { startStubLamnaPlus, type StubLamnaPlus } from '../fault/stub-lamnaplus-http.js';
import {
  holdRowLock,
  lockWaiters,
  startOutboxReplicas,
  stopOutboxReplicas,
  type OutboxReplica,
} from '../fault/outbox-race.js';
import { ensureUser, resetDatabase, type TestUser } from '../helpers.js';
import { kitchenState, waitFor } from './helpers.js';

const POLL_MS = 3_000;
const app = createApp();
let stub: StubLamnaPlus;
let originalApiUrl: string;
let originalProcessApiUrl: string | undefined;
let user: TestUser;
let replicas: OutboxReplica[] = [];

async function pendingSpaceCreate(): Promise<{ outboxId: string; designId: string }> {
  const design = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-13', state: kitchenState([600]) });
  expect(design.status).toBe(201);
  stub.failAt(1, 'before');
  const res = await request(app)
    .post('/api/v1/lamnaplus/spaces')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ designId: design.body.id, lamnaPlusProjectId: 42, roomId: 'room-1', name: 'Kitchen' });
  expect(res.status).toBe(200);
  expect(res.body.outboxId).toBeTruthy();
  stub.reset();
  return { outboxId: res.body.outboxId, designId: design.body.id };
}

/** Start `n` replicas, force them to read the row as pending together, then release. */
async function race(n: number, outboxId: string) {
  replicas = await startOutboxReplicas(n);
  const lock = await holdRowLock(prisma as unknown as PrismaClient, 'LamnaPlusOutbox', outboxId);
  for (const r of replicas) r.outbox.startOutboxWorker();
  const allBlocked = await waitFor(async () => (await lockWaiters(prisma as unknown as PrismaClient)) >= n, {
    timeoutMs: POLL_MS + 5_000,
  });
  await lock.release();
  const settled = await waitFor(
    async () => {
      const row = await prisma.lamnaPlusOutbox.findUnique({ where: { id: outboxId } });
      return row?.status === 'done' || row?.status === 'failed';
    },
    { timeoutMs: 5_000 }
  );
  // Let any in-flight duplicate finish so its external call is counted.
  await new Promise((r) => setTimeout(r, 300));
  stopOutboxReplicas(replicas);
  replicas = [];
  return { allBlocked, settled };
}

beforeAll(async () => {
  stub = await startStubLamnaPlus();
  originalApiUrl = env.LAMNAPLUS_API_URL;
  originalProcessApiUrl = process.env.LAMNAPLUS_API_URL;
  env.LAMNAPLUS_API_URL = stub.url;
  process.env.LAMNAPLUS_API_URL = stub.url;
});

beforeEach(async () => {
  stub.reset();
  await resetDatabase();
  user = await ensureUser({ id: 'r13-user', orgId: 'r13-org', roles: ['admin'] });
});

afterEach(() => {
  stopOutboxReplicas(replicas);
  replicas = [];
});

afterAll(async () => {
  env.LAMNAPLUS_API_URL = originalApiUrl;
  if (originalProcessApiUrl === undefined) delete process.env.LAMNAPLUS_API_URL;
  else process.env.LAMNAPLUS_API_URL = originalProcessApiUrl;
  await stub.close();
  restoreEnv();
  await prisma.$disconnect();
});

describe('R-13 outbox multi-replica lease', () => {
  it('single replica: pending row is executed exactly once (harness control)', async () => {
    const { outboxId, designId } = await pendingSpaceCreate();
    const { allBlocked, settled } = await race(1, outboxId);
    expect(allBlocked).toBe(true);
    expect(settled).toBe(true);
    expect(stub.callsTo('POST', '/space_mapping')).toBe(1);
    expect(stub.state.spaces).toHaveLength(1);
    const row = await prisma.lamnaPlusOutbox.findUnique({ where: { id: outboxId } });
    expect(row?.status).toBe('done');
    expect(await prisma.lamnaPlusSpaceLink.count({ where: { designId } })).toBe(1);
  }, 20_000);

  // Known bug R-13: runOnce() reads pending rows then sets inflight unconditionally — no lease, so every replica executes the row.
  it('two replicas racing on one pending row make exactly one external call', async () => {
    const { outboxId, designId } = await pendingSpaceCreate();
    const { settled } = await race(2, outboxId);
    expect(settled).toBe(true);
    expect(stub.callsTo('POST', '/space_mapping')).toBe(1);
    expect(stub.state.spaces).toHaveLength(1);
    const link = await prisma.lamnaPlusSpaceLink.findMany({ where: { designId } });
    expect(link).toHaveLength(1);
    expect(link[0]!.lpSpaceId).toBe(String(stub.state.spaces[0]!.id));
  }, 20_000);
});
