import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';
import { evaluateRulesForDesign } from '../src/services/mfg-workorder-eval.service.js';
import { panelRowKey } from '../src/services/panel-cut.service.js';
import type { DesignState } from '@lamna/types';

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
  mintDesignLabelBatch: vi.fn(async () => [{ panelUuid: 'u1', qrPayload: 'q1', panelIdentifier: 'P1' }]),
}));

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

    const wo = await prisma.workOrder.findUnique({ where: { id: first.body.workOrderId } });
    expect(wo?.factoryJobId).toBe(first.body.factoryJobId);

    const second = await request(app)
      .post(`/api/v1/designs/${designId}/release-to-factory`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    expect(second.status).toBe(200);
    expect(second.body.idempotent).toBe(true);
    expect(second.body.factoryJobId).toBe(first.body.factoryJobId);

    const all = await prisma.workOrder.findMany({ where: { designId } });
    expect(all).toHaveLength(1);
  });

  it('label.scan marks panel cut and dedupes by scanId', async () => {
    process.env.LAMNAPLUS_WEBHOOK_SECRET = 'test-webhook-secret';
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
        .set('x-lamna-webhook-secret', 'test-webhook-secret')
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
});
