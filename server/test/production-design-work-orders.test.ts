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
});
