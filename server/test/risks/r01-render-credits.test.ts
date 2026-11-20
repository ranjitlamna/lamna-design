/**
 * R-01 — Render-credit refund mismatch.
 *
 * Drives the real `/api/v1/render` routes and the real CPU-preview queue
 * adapter. Worker failure is injected by pointing `UPLOAD_DIR` at a regular
 * file so the real `renderPreviewForJob` cannot create `renders/` and the
 * real `markFailed` refund path runs.
 *
 * Fixture: free grant 10 credits / user / month, `still_4k` costs 4,
 * purchased org balance starts at 20.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const restoreEnv = vi.hoisted(() => {
  const overrides: Record<string, string> = {
    REDIS_URL: '',
    BLENDER_PATH: '',
    RENDER_FREE_CREDITS_PER_USER: '10',
    RENDER_CREDIT_4K: '4',
    RENDER_MAX_INFLIGHT: '0',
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

import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db.js';
import { ensureUser, resetDatabase, type TestUser } from '../helpers.js';
import { kitchenState, makeUploadDirs, waitForRenderJob } from './helpers.js';

const app = createApp();
const dirs = makeUploadDirs('r01');
const PURCHASED_START = 20;
const COST = 4;

interface CreditsView {
  purchased: number;
  spentThisMonth: number;
  freeRemaining: number;
  total: number;
}

async function credits(user: TestUser): Promise<CreditsView> {
  const res = await request(app).get('/api/v1/render/credits').set('Authorization', `Bearer ${user.token}`);
  expect(res.status).toBe(200);
  return {
    purchased: res.body.purchasedBalance,
    spentThisMonth: res.body.renderCreditsSpentThisMonth,
    freeRemaining: res.body.freeRemaining,
    total: res.body.balance,
  };
}

async function seedUser(tag: string, priorSpend: number) {
  const user = await ensureUser({ id: `r01-${tag}`, orgId: `r01-org-${tag}`, roles: ['admin'] });
  await prisma.renderCredits.upsert({
    where: { orgId: user.orgId },
    create: { orgId: user.orgId, balance: PURCHASED_START },
    update: { balance: PURCHASED_START },
  });
  const design = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-01', state: kitchenState([600]) });
  expect(design.status).toBe(201);
  if (priorSpend > 0) {
    // Earlier completed renders this month (history only — consumed the free grant first).
    await prisma.renderJob.create({
      data: {
        orgId: user.orgId,
        designId: design.body.id,
        kind: 'still_4k',
        status: 'done',
        creditCost: priorSpend,
        createdByUserId: user.id,
      },
    });
  }
  return { user, designId: design.body.id as string };
}

async function enqueue(user: TestUser, designId: string) {
  const res = await request(app)
    .post('/api/v1/render')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ designId, kind: 'still_4k', engine: 'eevee' });
  expect(res.status).toBe(202);
  expect(res.body.creditCost).toBe(COST);
  return res.body.id as string;
}

/** Enqueue while the worker cannot write its artifact; wait for the real failure path. */
async function enqueueAndFail(user: TestUser, designId: string) {
  env.UPLOAD_DIR = dirs.broken;
  try {
    const jobId = await enqueue(user, designId);
    const job = await waitForRenderJob(jobId);
    expect(job?.status).toBe('failed');
    return jobId;
  } finally {
    env.UPLOAD_DIR = dirs.good;
  }
}

beforeEach(async () => {
  env.UPLOAD_DIR = dirs.good;
  await resetDatabase();
});

afterEach(() => {
  env.UPLOAD_DIR = dirs.good;
});

afterAll(async () => {
  dirs.cleanup();
  restoreEnv();
  await prisma.$disconnect();
});

describe('R-01 render credits: charge at enqueue', () => {
  it('free-only charge consumes the free grant and leaves purchased untouched', async () => {
    const { user, designId } = await seedUser('charge-free', 0);
    expect(await credits(user)).toEqual({ purchased: 20, spentThisMonth: 0, freeRemaining: 10, total: 30 });
    const jobId = await enqueue(user, designId);
    expect(await credits(user)).toEqual({ purchased: 20, spentThisMonth: 4, freeRemaining: 6, total: 26 });
    expect((await waitForRenderJob(jobId))?.status).toBe('done');
    expect(await credits(user)).toEqual({ purchased: 20, spentThisMonth: 4, freeRemaining: 6, total: 26 });
  });

  it('mixed charge splits free remainder and purchased balance; success leaves it unchanged', async () => {
    const { user, designId } = await seedUser('charge-mixed', 8);
    expect(await credits(user)).toEqual({ purchased: 20, spentThisMonth: 8, freeRemaining: 2, total: 22 });
    const jobId = await enqueue(user, designId);
    expect(await credits(user)).toEqual({ purchased: 18, spentThisMonth: 12, freeRemaining: 0, total: 18 });
    expect((await waitForRenderJob(jobId))?.status).toBe('done');
    expect(await credits(user)).toEqual({ purchased: 18, spentThisMonth: 12, freeRemaining: 0, total: 18 });
  });

  it('purchased-only charge debits the full cost from purchased balance', async () => {
    const { user, designId } = await seedUser('charge-paid', 12);
    expect(await credits(user)).toEqual({ purchased: 20, spentThisMonth: 12, freeRemaining: 0, total: 20 });
    const jobId = await enqueue(user, designId);
    expect(await credits(user)).toEqual({ purchased: 16, spentThisMonth: 16, freeRemaining: 0, total: 16 });
    expect((await waitForRenderJob(jobId))?.status).toBe('done');
  });
});

/** Balances a user can actually spend (excludes the informational month-spend counter). */
function balances(v: CreditsView) {
  return { purchased: v.purchased, freeRemaining: v.freeRemaining, total: v.total };
}

describe('R-01 render credits: refund on worker failure', () => {
  it('purchased-only: failure refunds exactly the purchased debit', async () => {
    const { user, designId } = await seedUser('fail-paid', 12);
    const before = await credits(user);
    await enqueueAndFail(user, designId);
    expect(balances(await credits(user))).toEqual(balances(before));
  });

  // Month spend ignores failed jobs. A refund must not stay on the spend counter.
  it('purchased-only: a refunded failure is not reported as spend this month', async () => {
    const { user, designId } = await seedUser('fail-paid-spend', 12);
    const before = await credits(user);
    await enqueueAndFail(user, designId);
    expect((await credits(user)).spentThisMonth).toBe(before.spentThisMonth);
  });

  it('purchased-only: retry after failure charges again and succeeds without drift', async () => {
    const { user, designId } = await seedUser('retry-paid', 12);
    const failedId = await enqueueAndFail(user, designId);
    expect(balances(await credits(user))).toEqual({ purchased: 20, freeRemaining: 0, total: 20 });
    const retry = await request(app)
      .post(`/api/v1/render/${failedId}/retry`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(retry.status).toBe(202);
    expect((await waitForRenderJob(retry.body.id))?.status).toBe('done');
    expect(balances(await credits(user))).toEqual({ purchased: 16, freeRemaining: 0, total: 16 });
  });

  // Free-grant jobs store purchasedDebit 0. Failure must not mint purchased credits.
  it('free-only: failure restores the free grant and does not mint purchased credits', async () => {
    const { user, designId } = await seedUser('fail-free', 0);
    const before = await credits(user);
    await enqueueAndFail(user, designId);
    const after = await credits(user);
    expect(after.purchased).toBe(before.purchased);
    expect(after.freeRemaining).toBe(before.freeRemaining);
    expect(after.total).toBe(before.total);
  });

  // Mixed jobs refund only the purchased split stored on the payload.
  it('mixed: failure refunds only the purchased part to purchased balance', async () => {
    const { user, designId } = await seedUser('fail-mixed', 8);
    const before = await credits(user);
    await enqueueAndFail(user, designId);
    const after = await credits(user);
    expect(after.purchased).toBe(before.purchased);
    expect(after.freeRemaining).toBe(before.freeRemaining);
    expect(after.total).toBe(before.total);
  });

  // Repeated free-grant failures stay at the seeded purchased balance.
  it('repeated free-only failures never grow the purchased balance', async () => {
    const { user, designId } = await seedUser('fail-repeat', 0);
    for (let i = 0; i < 2; i++) await enqueueAndFail(user, designId);
    expect((await credits(user)).purchased).toBe(PURCHASED_START);
  });
});
