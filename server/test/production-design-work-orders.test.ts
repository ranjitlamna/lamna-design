import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

const state = {
  designName: 'Production handoff test',
  rooms: [{ id: 'room-1', name: 'Kitchen', walls: [], modules: [] }],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createDesignAndProductionPin(token: string) {
  const created = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Production handoff test', state });
  expect(created.status).toBe(201);

  const handoff = await request(app)
    .post(`/api/v1/designs/${created.body.id}/send-to-production`)
    .set('Authorization', `Bearer ${token}`)
    .send({ mode: 'shared' });
  expect([200, 201]).toContain(handoff.status);
  expect(handoff.body.productionDesignId).toBeTruthy();

  return { designId: created.body.id as string, productionDesignId: handoff.body.productionDesignId as string };
}

describe('Production Design backed work orders', () => {
  it('allows POST /work-orders to consume and link a pending ProductionDesign', async () => {
    const user = await ensureUser({ id: 'pd-wo-user', orgId: 'pd-wo-org', roles: ['admin'] });
    const { designId, productionDesignId } = await createDesignAndProductionPin(user.token);

    const res = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ designId, productionDesignId });

    expect(res.status).toBe(201);
    const pd = await prisma.productionDesign.findUnique({ where: { id: productionDesignId } });
    expect(pd?.status).toBe('verified');
    expect(pd?.workOrderId).toBe(res.body.id);
    const createdWo = await prisma.workOrder.findUnique({ where: { id: res.body.id } });
    expect(createdWo?.productionDesignId).toBe(productionDesignId);

    const usage = await prisma.mesUsageRecord.findMany({
      where: { orgId: user.orgId, kind: 'wo.created', subjectId: res.body.id },
    });
    expect(usage).toHaveLength(1);
    expect(usage[0]?.meta).toContain(productionDesignId);
  });

  it('records MES usage when verify-publish creates a work order', async () => {
    const user = await ensureUser({ id: 'pd-verify-user', orgId: 'pd-verify-org', roles: ['admin'] });
    const { productionDesignId } = await createDesignAndProductionPin(user.token);

    const res = await request(app)
      .post(`/api/v1/production-designs/${productionDesignId}/verify-publish`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    expect(res.status).toBe(201);
    const workOrderId = res.body.workOrder.id as string;
    const usage = await prisma.mesUsageRecord.findMany({
      where: { orgId: user.orgId, kind: 'wo.created', subjectId: workOrderId },
    });
    expect(usage).toHaveLength(1);
    expect(usage[0]?.meta).toContain(productionDesignId);
  });

  it('verify-publish creates extra scoped WOs on the same ProductionDesign', async () => {
    const user = await ensureUser({ id: 'pd-scope-user', orgId: 'pd-scope-org', roles: ['admin'] });
    const scopedState = {
      designName: 'Scoped PD',
      rooms: [
        { id: 'kitchen', name: 'Kitchen', walls: [], modules: [] },
        { id: 'bedroom', name: 'Bedroom', walls: [], modules: [] },
      ],
      workscopes: [
        { id: 'ws-k', name: 'Kitchen only', roomIds: ['kitchen'] },
        { id: 'ws-b', name: 'Bedroom only', roomIds: ['bedroom'] },
      ],
      activeWorkscopeId: 'ws-k',
    };
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Scoped PD', state: scopedState });
    expect(created.status).toBe(201);

    const handoff = await request(app)
      .post(`/api/v1/designs/${created.body.id}/send-to-production`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ mode: 'shared' });
    expect([200, 201]).toContain(handoff.status);
    const productionDesignId = handoff.body.productionDesignId as string;

    const res = await request(app)
      .post(`/api/v1/production-designs/${productionDesignId}/verify-publish`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(res.status).toBe(201);
    expect(res.body.workOrders).toHaveLength(2);

    const siblings = await prisma.workOrder.findMany({
      where: { productionDesignId },
      orderBy: { createdAt: 'asc' },
    });
    expect(siblings).toHaveLength(2);
    const pd = await prisma.productionDesign.findUnique({ where: { id: productionDesignId } });
    expect(pd?.workOrderId).toBe(res.body.workOrder.id);
    expect(siblings.map((w) => w.id)).toEqual(expect.arrayContaining([res.body.workOrder.id]));

    const extra = siblings.find((w) => w.id !== res.body.workOrder.id);
    expect(extra?.notes).toBe('Bedroom only');

    const listed = await request(app)
      .get('/api/v1/production-designs?status=verified')
      .set('Authorization', `Bearer ${user.token}`);
    expect(listed.status).toBe(200);
    const row = listed.body.items.find((p: { id: string }) => p.id === productionDesignId);
    expect(row.workOrders).toHaveLength(2);
    expect(row.workOrders.map((w: { scopeName: string | null }) => w.scopeName)).toEqual(
      expect.arrayContaining(['Kitchen only', 'Bedroom only'])
    );

    const republish = await request(app)
      .post(`/api/v1/production-designs/${productionDesignId}/verify-publish`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ workOrderId: extra!.id });
    expect(republish.status).toBe(201);
    expect(republish.body.republished).toBe(true);
    expect(republish.body.workOrder.id).toBe(extra!.id);
  });
});
