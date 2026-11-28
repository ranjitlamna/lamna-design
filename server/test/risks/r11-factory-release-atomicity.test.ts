/**
 * R-11 — Factory release spans local and remote systems without atomicity.
 *
 * Drives the real `POST /api/v1/designs/:id/release-to-factory` route and the
 * real LamnaPlus REST client against the stub Plus HTTP server. Faults:
 *   - `before`: Plus rejects request N without applying it.
 *   - `after`:  Plus applies request N but the response is lost (503).
 *   - local:    the machine-queue step throws after all Plus writes.
 * After a failed attempt the same release is retried. Convergence means:
 *   - one completed order, with any acknowledged partial delivery resumed on its tracked order;
 *   - Plus cutlist rows for the design == one clean push, all tracked locally;
 *   - Plus labels for the design/revision == one physical-panel set;
 *   - at most one Plus layout run, and it is the one the machine queue uses.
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

const localFaults = vi.hoisted(() => ({ machineQueue: 0 }));

vi.mock('../../src/services/machine-queue.service.js', async (orig) => {
  const actual = await orig<typeof import('../../src/services/machine-queue.service.js')>();
  return {
    ...actual,
    enqueueMachineQueueItems: async (...args: Parameters<typeof actual.enqueueMachineQueueItems>) => {
      if (localFaults.machineQueue > 0) {
        localFaults.machineQueue -= 1;
        throw new Error('injected: machine queue write failed');
      }
      return actual.enqueueMachineQueueItems(...args);
    },
  };
});

import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db.js';
import { startStubLamnaPlus, type FailMode, type StubLamnaPlus } from '../fault/stub-lamnaplus-http.js';
import { ensureUser, resetDatabase, type TestUser } from '../helpers.js';
import { kitchenState } from './helpers.js';

const app = createApp();
const LP_PROJECT = 42;
const LP_SPACE = 1;
let stub: StubLamnaPlus;
let originalApiUrl: string;
let user: TestUser;

interface Baseline {
  requests: Array<{ method: string; path: string }>;
  cutlistRows: number;
  labels: number;
}
let baseline: Baseline;

async function freshDesign(): Promise<string> {
  await resetDatabase();
  stub.reset();
  stub.state.materials.push(...[8,18].map(thickness => ({ id: 100 + thickness, project_id: LP_PROJECT, name: 'White Laminate', thickness })));
  stub.state.spaces.push({ id: LP_SPACE, project_id: LP_PROJECT, name: 'Kitchen' });
  localFaults.machineQueue = 0;
  user = await ensureUser({ id: 'r11-user', orgId: 'r11-org', roles: ['admin'] });
  const created = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-11 release', state: kitchenState([600, 900]) });
  expect(created.status).toBe(201);
  await prisma.design.update({
    where: { id: created.body.id },
    data: { lamnaPlusProjectId: String(LP_PROJECT), lamnaPlusSpaceId: String(LP_SPACE) },
  });
  return created.body.id as string;
}

function release(designId: string) {
  return request(app)
    .post(`/api/v1/designs/${designId}/release-to-factory`)
    .set('Authorization', `Bearer ${user.token}`)
    .send({});
}

/** Returns human-readable invariant violations (empty when converged). */
async function violations(designId: string): Promise<string[]> {
  const out: string[] = [];
  const wos = await prisma.workOrder.findMany({ where: { designId } });
  if (wos.length !== 1) out.push(`work orders: ${wos.length} (want 1)`);
  const wo = wos[0];
  if (wo && !wo.factoryJobId) out.push('work order has no factoryJobId');

  const rows = stub.state.cutlistRows.filter((r) => r.project_id === LP_PROJECT && r.space_id === LP_SPACE);
  if (rows.length !== baseline.cutlistRows) {
    out.push(`plus cutlist rows: ${rows.length} (want ${baseline.cutlistRows})`);
  }
  const design = await prisma.design.findUnique({ where: { id: designId } });
  const tracked = new Set(
    (JSON.parse(design?.lamnaPlusCutlistIds ?? '[]') as Array<string | number>).map(String)
  );
  const orphanRows = rows.filter((r) => !tracked.has(String(r.id))).length;
  if (orphanRows > 0) out.push(`plus cutlist rows not tracked by design: ${orphanRows}`);

  const labels = stub.state.labels.filter((l) => l.designId === designId);
  if (labels.length !== baseline.labels) out.push(`plus labels: ${labels.length} (want ${baseline.labels})`);

  const runs = stub.state.layoutRuns.filter((r) => r.projectId === LP_PROJECT);
  if (runs.length > 1) out.push(`plus layout runs: ${runs.length} (want <= 1)`);
  if (wo && runs.length > 0) {
    const mq = await prisma.machineQueue.findMany({ where: { workOrderId: wo.id } });
    const used = new Set(
      mq.map((m) => (JSON.parse(m.payloadJson) as { layoutRunId?: number }).layoutRunId).filter(Boolean)
    );
    const orphanRuns = runs.filter((r) => !used.has(r.id)).length;
    if (orphanRuns > 0) out.push(`plus layout runs not referenced by machine queue: ${orphanRuns}`);
  }
  return out;
}

function stepIndex(method: string, path: string): number {
  const i = baseline.requests.findIndex((r) => r.method === method && r.path === path);
  expect(i, `baseline has ${method} ${path}`).toBeGreaterThanOrEqual(0);
  return i + 1;
}

/** Fail request `n` of the first attempt, then retry once if that attempt failed. */
async function failThenRetry(n: number, mode: FailMode) {
  const designId = await freshDesign();
  stub.failAt(n, mode);
  const first = await release(designId);
  stub.clearFailure();
  const problems: string[] = [];
  if (first.status >= 400) {
    const pending = await prisma.workOrder.findMany({ where: { designId } });
    if (pending.length > 1 || pending.some(wo => !wo.releaseKey || !wo.factoryJobId || !wo.artifacts?.includes('"receipt":"failed"'))) {
      problems.push('Failed attempt left an untracked factory order');
    }
    const retry = await release(designId);
    if (pending.length && retry.body.workOrderId !== pending[0]!.id) problems.push('Retry replaced the pending order');
    if (![200,201].includes(retry.status)) problems.push(`retry status ${retry.status}: ${JSON.stringify(retry.body)}`);
  } else if (first.status !== 201) {
    problems.push(`first attempt status ${first.status}`);
  }
  problems.push(...(await violations(designId)));
  return { designId, firstStatus: first.status, problems };
}

beforeAll(async () => {
  stub = await startStubLamnaPlus();
  originalApiUrl = env.LAMNAPLUS_API_URL;
  env.LAMNAPLUS_API_URL = stub.url;

  const designId = await freshDesign();
  const res = await release(designId);
  expect(res.status, JSON.stringify({ body: res.body, requests: stub.requests.map(r => r.path) })).toBe(201);
  baseline = {
    requests: stub.requests.map((r) => ({ method: r.method, path: r.path })),
    cutlistRows: stub.state.cutlistRows.length,
    labels: stub.state.labels.length,
  };
});

beforeEach(() => {
  localFaults.machineQueue = 0;
});

afterAll(async () => {
  env.LAMNAPLUS_API_URL = originalApiUrl;
  await stub.close();
  restoreEnv();
  await prisma.$disconnect();
});

describe('R-11 factory release against stub LamnaPlus', () => {
  it('clean release creates one WO, one cutlist set, one label set, one layout run', async () => {
    expect(baseline.cutlistRows).toBeGreaterThan(0);
    expect(baseline.labels).toBeGreaterThan(0);
    for (const step of [
      ['POST', '/cutlists'],
      ['POST', '/cutlists/labels/design-batch'],
      ['POST', '/optimizer/nest'],
      ['POST', '/cutlists/layout-runs'],
    ] as const) {
      expect(baseline.requests.some((r) => r.method === step[0] && r.path === step[1]), step.join(' ')).toBe(true);
    }
    const designId = await freshDesign();
    expect((await release(designId)).status).toBe(201);
    expect(await violations(designId)).toEqual([]);
    expect(stub.state.layoutRuns).toHaveLength(1);
  });

  it('Plus rejects any single request (not applied): retry converges with no duplicates or orphans', async () => {
    const report: string[] = [];
    for (let n = 1; n <= baseline.requests.length; n++) {
      const step = baseline.requests[n - 1]!;
      const { firstStatus, problems } = await failThenRetry(n, 'before');
      for (const p of problems) report.push(`#${n} ${step.method} ${step.path} (first=${firstStatus}): ${p}`);
    }
    expect(report).toEqual([]);
  }, 120_000);

  it('Plus applies POST /cutlists but the response is lost: retry does not duplicate rows', async () => {
    const { problems } = await failThenRetry(stepIndex('POST', '/cutlists'), 'after');
    expect(problems).toEqual([]);
  });

  it('Plus applies label mint but the response is lost: retry does not mint a second label set', async () => {
    const { problems } = await failThenRetry(stepIndex('POST', '/cutlists/labels/design-batch'), 'after');
    expect(problems).toEqual([]);
  });

  it('local failure after all Plus writes: retry leaves no orphan labels or layout runs', async () => {
    const designId = await freshDesign();
    localFaults.machineQueue = 1;
    const first = await release(designId);
    expect(first.status).toBeGreaterThanOrEqual(400);
    const pending = await prisma.workOrder.findMany({ where: { designId } });
    expect(pending).toHaveLength(1);
    expect(pending[0]!.artifacts).toContain('"receipt":"failed"');
    const retry = await release(designId);
    expect(retry.status).toBe(200);
    expect(retry.body.workOrderId).toBe(pending[0]!.id);
    expect(await violations(designId)).toEqual([]);
  });

  it('re-releasing the same revision is idempotent in Plus as well as locally', async () => {
    const designId = await freshDesign();
    expect((await release(designId)).status).toBe(201);
    const again = await release(designId);
    expect(again.status).toBe(200);
    expect(again.body.idempotent).toBe(true);
    expect(await violations(designId)).toEqual([]);
  });
});
