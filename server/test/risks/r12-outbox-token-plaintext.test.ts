/**
 * R-12 — LamnaPlus outbox stores plaintext access tokens.
 *
 * A live-sync write goes through the real `/api/v1/lamnaplus/spaces` route →
 * `dispatchOrEnqueue`. The stub Plus server rejects the inline attempt (503)
 * so the real `enqueue()` persists an outbox row. The raw bearer token must
 * not be recoverable from the persisted row or from a table dump.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db.js';
import { startStubLamnaPlus, type StubLamnaPlus } from '../fault/stub-lamnaplus-http.js';
import { ensureUser, resetDatabase, type TestUser } from '../helpers.js';
import { kitchenState } from './helpers.js';

const app = createApp();
let stub: StubLamnaPlus;
let originalApiUrl: string;
let user: TestUser;

async function enqueueSpaceCreate(): Promise<string> {
  const design = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-12', state: kitchenState([600]) });
  expect(design.status).toBe(201);

  stub.failAt(1, 'before');
  const res = await request(app)
    .post('/api/v1/lamnaplus/spaces')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ designId: design.body.id, lamnaPlusProjectId: 42, roomId: 'room-1', name: 'Kitchen' });
  expect(res.status).toBe(200);
  expect(res.body.succeeded).toBe(false);
  expect(res.body.outboxId).toBeTruthy();
  expect(stub.callsTo('POST', '/space_mapping')).toBe(1);
  return res.body.outboxId as string;
}

beforeAll(async () => {
  stub = await startStubLamnaPlus();
  originalApiUrl = env.LAMNAPLUS_API_URL;
  env.LAMNAPLUS_API_URL = stub.url;
});

beforeEach(async () => {
  stub.reset();
  await prisma.lamnaPlusOutbox.deleteMany();
  await resetDatabase();
  user = await ensureUser({ id: 'r12-user', orgId: 'r12-org', roles: ['admin'] });
});

afterAll(async () => {
  env.LAMNAPLUS_API_URL = originalApiUrl;
  await stub.close();
  restoreEnv();
  await prisma.$disconnect();
});

describe('R-12 outbox token storage', () => {
  // Known bug R-12: enqueue() serialises the caller's bearer token into payload._token in plaintext.
  it('persisted outbox row does not contain the raw access token', async () => {
    const id = await enqueueSpaceCreate();
    const row = await prisma.lamnaPlusOutbox.findUnique({ where: { id } });
    expect(row).toBeTruthy();
    expect(row!.payload).not.toContain(user.token);
    expect(JSON.parse(row!.payload)).not.toHaveProperty('_token', user.token);
  });

  // Known bug R-12: a plain table dump (backup / read replica / SQL console) exposes the live token.
  it('a raw table dump does not expose the access token', async () => {
    await enqueueSpaceCreate();
    const dump = await prisma.$queryRawUnsafe<Array<{ j: string }>>(
      `SELECT row_to_json(t)::text AS j FROM "LamnaPlusOutbox" t`
    );
    expect(dump.length).toBeGreaterThan(0);
    for (const { j } of dump) expect(j).not.toContain(user.token);
  });

  it('admin sync inspector does not return the token for queued/failed rows', async () => {
    const id = await enqueueSpaceCreate();
    await prisma.lamnaPlusOutbox.update({ where: { id }, data: { status: 'failed', lastError: '503: Plus unavailable' } });
    const res = await request(app)
      .get('/api/v1/admin/lamnaplus-sync')
      .set('Authorization', `Bearer ${user.token}`);
    expect(res.status).toBe(200);
    expect(res.body.recentFailed).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain(user.token);
  });
});
