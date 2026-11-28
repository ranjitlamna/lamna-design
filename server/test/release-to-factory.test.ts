import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';
import { evaluateRulesForDesign } from '../src/services/mfg-workorder-eval.service.js';
import { panelRowKey } from '../src/services/panel-cut.service.js';
import type { DesignState } from '@lamna/types';
import { readFactoryHandoffMeta } from '@lamna/parametric';
import { env } from '../src/config/env.js';

vi.mock('../src/services/push-cutlist.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/push-cutlist.service.js')>();
  return {
    ...actual,
    pushFullJobTreeCutlist: vi.fn(async () => ({
      pushed: true,
      rowCount: 2,
      panelCount: 2,
      unmappedMaterials: [],
      lamnaPlusCutlistIds: ['101'],
      lamnaPlusSpaceId: '1',
      lamnaPlusModuleId: null,
      lamnaPlusLastPushAt: new Date().toISOString(),
      modulePushCount: 1,
    })),
    cutlistRowsToLabelPanels: actual.cutlistRowsToLabelPanels,
  };
});

vi.mock('../src/services/lamnaplus-cutlist.service.js', () => ({
  readLayoutPieceBoards: vi.fn(async () => {
    const { factoryCopies, generateCutlistFromState } = await import('@lamna/parametric');
    return new Map(Array.from(factoryCopies(generateCutlistFromState(state, undefined, true)), piece => [piece.copyId, 'A1']));
  }),
  mintDesignLabelBatch: vi.fn(async () => [{ panelUuid: 'u1', qrPayload: 'q1', panelIdentifier: 'P1' }]),
}));

vi.mock('../src/services/lp-production-orchestration.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/lp-production-orchestration.service.js')>();
  return {
    ...actual,
    orchestrateProjectLayoutRunSafe: vi.fn(async () => ({
      layoutRunId: 77,
      algorithm: 'test',
      boardCount: 1,
      machine: 'beam-saw' as const,
      efficiencyPercentage: 0.5,
    })),
  };
});

const app = createApp();

const state: DesignState = {
  designName: 'Release test',
  rooms: [
    {
      id: 'room-1',
      name: 'Kitchen',
      walls: [],
      modules: [
        {
          id: 'mod-1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'White Laminate',
        },
      ],
    },
  ],
};

async function seedLinkedDesign(token: string, orgId: string) {
  const created = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Release test', state });
  expect(created.status).toBe(201);
  const designId = created.body.id as string;
  await prisma.design.update({
    where: { id: designId },
    data: { lamnaPlusProjectId: '42', lamnaPlusSpaceId: '1', orgId },
  });
  return designId;
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('release-to-factory + label.scan', () => {
  it('creates WO with factoryJobId and is idempotent on same revision', async () => {
    const user = await ensureUser({ id: 'rel-user', orgId: 'rel-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);

    const first = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    expect(first.status).toBe(201);
    expect(first.body.factoryJobId).toMatch(/^fj_/);
    expect(first.body.workOrderId).toBeTruthy();
    expect(first.body.lamnaPlusProjectId).toBe('42');
    expect(first.body.cutlistHash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.body.pinnedDesignRevision).toBeGreaterThanOrEqual(1);

    const wo = await prisma.workOrder.findUnique({ where: { id: first.body.workOrderId } });
    expect(wo?.factoryJobId).toBe(first.body.factoryJobId);
    expect(wo?.state).toBe('draft');

    const second = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    expect(second.status).toBe(200);
    expect(second.body.idempotent).toBe(true);
    expect(first.body.labelCount).toBeGreaterThan(0);
    expect(second.body.labelCount).toBe(first.body.labelCount);
    expect(second.body.factoryJobId).toBe(first.body.factoryJobId);

    const all = await prisma.workOrder.findMany({ where: { designId } });
    expect(all).toHaveLength(1);
  });

  it('delivers a verified production pin to Plus before acknowledging it', async () => {
    const user = await ensureUser({ id: 'verified-dispatch', orgId: 'verified-dispatch-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);
    const post = (url: string) => request(app).post('/api/v1/' + url).set('Authorization', 'Bearer ' + user.token);
    const handoff = await post('designs/' + designId + '/send-to-production').send({ mode: 'shared' });
    const verified = await post('production-designs/' + handoff.body.productionDesignId + '/verify-publish').send({});
    expect(verified.status).toBe(201);
    const { pushFullJobTreeCutlist } = await import('../src/services/push-cutlist.service.js');
    vi.mocked(pushFullJobTreeCutlist).mockClear();
    const send = () => post('designs/' + designId + '/release-to-factory').send({});
    const first = await send();
    expect(first.body.issue?.receipt).toBe('accepted');
    expect(first.body.workOrderId).toBe(verified.body.workOrder.id);
    expect(pushFullJobTreeCutlist).toHaveBeenCalledTimes(1);
    const retry = await send();
    expect(retry.body.idempotent).toBe(true);
    expect(pushFullJobTreeCutlist).toHaveBeenCalledTimes(1);
  });

  it('preserves a previously accepted factory receipt after the compiled cutlist changes', async () => {
    const user = await ensureUser({ id: 'legacy-issue', orgId: 'legacy-factory', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);
    const issue = () => request(app).post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`).send({});
    const first = await issue();
    expect(first.status).toBe(201);
    const order = await prisma.workOrder.findUniqueOrThrow({ where: { id: first.body.workOrderId } });
    const artifacts = JSON.parse(order.artifacts!) as Array<{ kind: string; cutlistHash?: string }>;
    const earlier = artifacts.find(a => a.kind === 'factory_handoff')!;
    earlier.cutlistHash = 'sha256:earlier-compiler';
    const oldReceipt = JSON.stringify(artifacts);
    await prisma.workOrder.update({ where: { id: order.id }, data: { artifacts: oldReceipt } });
    const retry = await issue();
    expect(retry.status).toBe(409);
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: order.id } })).artifacts).toBe(oldReceipt);
  });

  it('label.scan marks panel cut and dedupes by scanId', async () => {
    const user = await ensureUser({ id: 'scan-user', orgId: 'scan-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);

    const rel = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(rel.status).toBe(201);

    const wo = await prisma.workOrder.findUnique({ where: { id: rel.body.workOrderId } });
    const pinned = await prisma.designVersion.findUnique({
      where: {
        designId_revision: { designId, revision: wo!.pinnedDesignRevision! },
      },
    });
    const evalResult = evaluateRulesForDesign(JSON.parse(pinned!.state) as DesignState);
    const panelKey = panelRowKey(evalResult.enriched[0]!);

    const body = {
      event: 'label.scan',
      lamnaPlusProjectId: 42,
      data: {
        scanId: 'scan-abc-1',
        factoryJobId: rel.body.factoryJobId,
        panelKey,
      },
    };

    const post = () =>
      request(app)
        .post('/api/v1/integrations/lamnaplus/events')
        .set('x-lamna-webhook-secret', env.LAMNAPLUS_WEBHOOK_SECRET ?? '')
        .send(body);

    expect((await post()).status).toBe(200);

    const cuts = await prisma.mesUsageRecord.findMany({
      where: { orgId: user.orgId, kind: 'panel.cut', subjectId: rel.body.workOrderId },
    });
    expect(cuts.length).toBeGreaterThanOrEqual(1);

    expect((await post()).status).toBe(200);
    const cutsAfter = await prisma.mesUsageRecord.findMany({
      where: { orgId: user.orgId, kind: 'panel.cut', subjectId: rel.body.workOrderId },
    });
    expect(cutsAfter.length).toBe(cuts.length);
  });

  it('label.scan of every panel advances WO cutting → edging', async () => {
    const user = await ensureUser({ id: 'scan-all-user', orgId: 'scan-all-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);

    const rel = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(rel.status).toBe(201);
    expect(rel.body.cutlistHash).toMatch(/^sha256:[a-f0-9]{64}$/);

    const wo0 = await prisma.workOrder.findUnique({ where: { id: rel.body.workOrderId } });
    expect(wo0?.state).toBe('draft');

    const started = await request(app)
      .post('/api/v1/integrations/lamnaplus/events')
      .set('x-lamna-webhook-secret', env.LAMNAPLUS_WEBHOOK_SECRET ?? '')
      .send({
        event: 'jobwork.status',
        lamnaPlusProjectId: 42,
        data: { status: 'shop_start', factoryJobId: rel.body.factoryJobId },
      });
    expect(started.status).toBe(200);
    const woCutting = await prisma.workOrder.findUnique({ where: { id: rel.body.workOrderId } });
    expect(woCutting?.state).toBe('cutting');
    expect(wo0?.pinnedDesignRevision).toBe(rel.body.pinnedDesignRevision);
    expect(readFactoryHandoffMeta(wo0?.artifacts)?.cutlistHash).toBe(rel.body.cutlistHash);

    const pinned = await prisma.designVersion.findUnique({
      where: {
        designId_revision: { designId, revision: wo0!.pinnedDesignRevision! },
      },
    });
    const evalResult = evaluateRulesForDesign(JSON.parse(pinned!.state) as DesignState);

    for (const [i, row] of evalResult.enriched.entries()) {
      const body = {
        event: 'label.scan',
        lamnaPlusProjectId: 42,
        data: {
          scanId: `scan-all-${i}`,
          factoryJobId: rel.body.factoryJobId,
          panelKey: panelRowKey(row),
        },
      };
      const res = await request(app)
        .post('/api/v1/integrations/lamnaplus/events')
        .set('x-lamna-webhook-secret', env.LAMNAPLUS_WEBHOOK_SECRET ?? '')
        .send(body);
      expect(res.status).toBe(200);
    }

    const wo1 = await prisma.workOrder.findUnique({ where: { id: rel.body.workOrderId } });
    expect(wo1?.state).toBe('edging');
  });

  it('label.scan resolves WO by Plus project + panel name (P2-0)', async () => {
    const user = await ensureUser({ id: 'scan-proj-user', orgId: 'scan-proj-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);

    const rel = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(rel.status).toBe(201);

    const wo = await prisma.workOrder.findUnique({ where: { id: rel.body.workOrderId } });
    const pinned = await prisma.designVersion.findUnique({
      where: {
        designId_revision: { designId, revision: wo!.pinnedDesignRevision! },
      },
    });
    const evalResult = evaluateRulesForDesign(JSON.parse(pinned!.state) as DesignState);
    const first = evalResult.enriched[0]!;

    const res = await request(app)
      .post('/api/v1/integrations/lamnaplus/events')
      .set('x-lamna-webhook-secret', env.LAMNAPLUS_WEBHOOK_SECRET ?? '')
      .send({
        event: 'label.scan',
        lamnaPlusProjectId: 42,
        data: {
          scanId: 'scan-p20-project',
          panelIdentifier: `${first.panel}#1`,
          panelName: first.panel,
          dimension: `${first.length}x${first.width}x${first.thick}`,
          material: first.material,
        },
      });
    expect(res.status).toBe(200);

    const cuts = await prisma.mesUsageRecord.findMany({
      where: { orgId: user.orgId, kind: 'panel.cut', subjectId: rel.body.workOrderId },
    });
    expect(cuts.length).toBeGreaterThanOrEqual(1);
  });

  it('stays draft when the factory layout does not return a run', async () => {
    const { orchestrateProjectLayoutRunSafe } = await import(
      '../src/services/lp-production-orchestration.service.js'
    );
    vi.mocked(orchestrateProjectLayoutRunSafe).mockResolvedValueOnce(null);
    const user = await ensureUser({ id: 'rel-draft-user', orgId: 'rel-draft-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);

    const res = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    expect(res.status).toBe(400);
    const orders = await prisma.workOrder.findMany({ where: { designId } });
    expect(orders).toHaveLength(1);
    expect(orders[0]?.state).toBe('draft');
    expect(readFactoryHandoffMeta(orders[0]?.artifacts)?.steps?.layout).not.toBe(true);

    const started = await request(app)
      .post('/api/v1/integrations/lamnaplus/events')
      .set('x-lamna-webhook-secret', env.LAMNAPLUS_WEBHOOK_SECRET ?? '')
      .send({
        event: 'jobwork.status',
        lamnaPlusProjectId: 42,
        data: { status: 'cutting', factoryJobId: orders[0]?.factoryJobId },
      });
    expect(started.status).toBe(200);
    const still = await prisma.workOrder.findUnique({ where: { id: orders[0]!.id } });
    expect(still?.state).toBe('draft');
  });

  it('replays one order after a dropped reply, then revision B supersedes A', async () => {
    const { orchestrateProjectLayoutRunSafe } = await import(
      '../src/services/lp-production-orchestration.service.js'
    );
    const layout = vi.mocked(orchestrateProjectLayoutRunSafe);
    const before = layout.mock.calls.length;
    const user = await ensureUser({ id: 'replay-user', orgId: 'replay-org', roles: ['admin'] });
    const designId = await seedLinkedDesign(user.token, user.orgId);
    const issue = () => request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    const handoff = await request(app).post('/api/v1/designs/' + designId + '/send-to-production')
      .set('Authorization', 'Bearer ' + user.token).send({ mode: 'shared' });
    const first = await issue();
    expect(first.status).toBe(201);
    const dropped = await issue();
    expect(dropped.status).toBe(200);
    expect(dropped.body.idempotent).toBe(true);
    expect(dropped.body.workOrderId).toBe(first.body.workOrderId);
    expect(dropped.body.layoutRun?.layoutRunId).toBe(77);
    expect(layout.mock.calls.length - before).toBe(1);
    expect(await prisma.mesUsageRecord.count({ where: { orgId: user.orgId, kind: 'wo.created' } })).toBe(1);
    const original = await prisma.workOrder.findUniqueOrThrow({ where: { id: first.body.workOrderId } });
    const originalPacket = original.artifacts!;

    const nextState = {
      ...state,
      rooms: state.rooms.map(room => ({
        ...room,
        modules: room.modules.map(mod => ({ ...mod, material: 'Oak' })),
      })),
    };
    const saved = await request(app)
      .put(`/api/v1/designs/${designId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ state: nextState, message: 'Revision B' });
    expect(saved.status).toBe(200);

    layout.mockResolvedValueOnce({ layoutRunId: 88, algorithm: 'test', boardCount: 1, machine: 'beam-saw', efficiencyPercentage: 0.6 });
    const second = await issue();
    expect(second.status).toBe(201);
    expect((await issue()).body.layoutRun?.layoutRunId).toBe(88);
    expect(second.body.workOrderId).not.toBe(first.body.workOrderId);
    expect(second.body.pinnedDesignRevision).toBeGreaterThan(first.body.pinnedDesignRevision);
    expect(layout.mock.calls.length - before).toBe(2);
    expect(await prisma.mesUsageRecord.count({ where: { orgId: user.orgId, kind: 'wo.created' } })).toBe(2);

    const orders = await prisma.workOrder.findMany({ where: { designId }, orderBy: { pinnedDesignRevision: 'asc' } });
    expect(orders).toHaveLength(2);
    const packetA = JSON.parse(orders[0]!.artifacts!) as Array<{ kind?: string; envelope?: { receipt?: string; contentHash?: string } }>;
    const packetB = JSON.parse(orders[1]!.artifacts!) as Array<{ kind?: string; envelope?: { receipt?: string } }>;
    const envelope = (arts: typeof packetA) => arts.find(item => item.kind === 'issue_envelope' || item.envelope)?.envelope;
    expect(envelope(packetA)?.receipt).toBe('superseded');
    expect(envelope(JSON.parse(originalPacket) as typeof packetA)?.contentHash).toBe(envelope(packetA)?.contentHash);
    expect(envelope(packetB)?.receipt).toBe('accepted');
    const stale = await request(app).post('/api/v1/designs/' + designId + '/release-to-factory')
      .set('Authorization', 'Bearer ' + user.token).send({ productionDesignId: handoff.body.productionDesignId, designRevision: first.body.pinnedDesignRevision });
    expect(stale.status).toBe(409);
    expect(layout.mock.calls.length - before).toBe(2);
  });
});
