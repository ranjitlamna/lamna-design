/**
 * R-14 — No stuck-render watchdog.
 *
 * A render worker that dies leaves its job `queued` (died before start) or
 * `running` (died mid-render). Those rows count against
 * `RENDER_MAX_INFLIGHT` forever and keep the user's credits. Expected: once a
 * job has been in flight longer than `BLENDER_TIMEOUT_MS`, the server
 * transitions it to `failed`, refunds it, and frees queue capacity.
 *
 * Crashes are simulated with the real route + `renderGate` (job accepted,
 * worker never picks it up) and by ageing `updatedAt` past the timeout.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const restoreEnv = vi.hoisted(() => {
  const overrides: Record<string, string> = {
    REDIS_URL: '',
    BLENDER_PATH: '',
    BLENDER_TIMEOUT_MS: '60000',
    RENDER_FREE_CREDITS_PER_USER: '0',
    RENDER_CREDIT_4K: '4',
    RENDER_MAX_INFLIGHT: '1',
    RATE_LIMIT_MAX: '10000',
  };
  const saved = Object.fromEntries(Object.keys(overrides).map((k) => [k, process.env[k]]));
  Object.assign(process.env, overrides);
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
});

vi.mock('../../src/lib/blender-path.js', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/blender-path.js')>()),
  detectBlenderPath: () => null,
}));

vi.mock('../../src/services/render-queue.service.js', async (orig) => {
  const actual = await orig<typeof import('../../src/services/render-queue.service.js')>();
  const { renderGate } = await import('../fault/fake-render-worker.js');
  return { ...actual, enqueueRender: renderGate.wrap(actual.enqueueRender) };
});

import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db.js';
import { renderGate } from '../fault/fake-render-worker.js';
import { ensureUser, resetDatabase, type TestUser } from '../helpers.js';
import { kitchenState, makeUploadDirs, waitFor } from './helpers.js';

const app = createApp();
const dirs = makeUploadDirs('r14');
const PURCHASED_START = 20;

let user: TestUser;
let designId: string;

async function purchased(): Promise<number> {
  return (await prisma.renderCredits.findUnique({ where: { orgId: user.orgId } }))!.balance;
}

function enqueue() {
  return request(app)
    .post('/api/v1/render')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ designId, kind: 'still_4k', engine: 'eevee' });
}

/** Push a job's last heartbeat (`updatedAt`) past the Blender timeout. */
async function age(jobId: string, status: 'queued' | 'running') {
  const past = new Date(Date.now() - 3 * env.BLENDER_TIMEOUT_MS);
  // Raw timestamps round-trip shifted by the session offset; compensate so Prisma reads the intended instant.
  const stored = new Date(past.getTime() + new Date().getTimezoneOffset() * 60_000);
  await prisma.$executeRaw`UPDATE "RenderJob" SET status = ${status}, "updatedAt" = ${stored}, "createdAt" = ${stored} WHERE id = ${jobId}`;
}

beforeEach(async () => {
  renderGate.reset();
  env.UPLOAD_DIR = dirs.good;
  await resetDatabase();
  user = await ensureUser({ id: 'r14-user', orgId: 'r14-org', roles: ['admin'] });
  await prisma.renderCredits.create({ data: { orgId: user.orgId, balance: PURCHASED_START } });
  const created = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-14', state: kitchenState([600]) });
  designId = created.body.id;
});

afterAll(async () => {
  renderGate.reset();
  dirs.cleanup();
  restoreEnv();
  await prisma.$disconnect();
});

describe('R-14 stuck render jobs', () => {
  it('an in-flight job holds a queue slot and its charge while the worker is alive', async () => {
    renderGate.blocked = true;
    const first = await enqueue();
    expect(first.status).toBe(202);
    expect(await purchased()).toBe(16);
    const second = await enqueue();
    expect(second.status).toBe(429);
  });

  for (const crash of [
    { stage: 'before start', status: 'queued' as const },
    { stage: 'during render', status: 'running' as const },
  ]) {
    // Known bug R-14: no watchdog fails/refunds stale queued/running jobs; they hold RENDER_MAX_INFLIGHT capacity forever.
    it(`worker crash ${crash.stage}: stale job is failed, refunded, and frees capacity`, async () => {
      renderGate.blocked = true;
      const stuck = await enqueue();
      expect(stuck.status).toBe(202);
      renderGate.drop();
      await age(stuck.body.id, crash.status);
      expect(await purchased()).toBe(16);

      renderGate.blocked = false;
      const next = await enqueue();
      expect(next.status).toBe(202);

      const reaped = await waitFor(
        async () => (await prisma.renderJob.findUnique({ where: { id: stuck.body.id } }))?.status === 'failed',
        { timeoutMs: 3_000 }
      );
      expect(reaped).toBe(true);
      const row = await prisma.renderJob.findUnique({ where: { id: stuck.body.id } });
      expect(row?.error).toBeTruthy();
      // 20 − 4 (stuck, refunded) − 4 (next) = 16
      expect(await purchased()).toBe(16);
    });
  }
});
