import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

vi.hoisted(() => {
  process.env.HARDWARE_CATALOG_PUBLISHER_IDS = 'hardware-developer';
});

const app = createApp();

const sampleState = { designName: 'Test', rooms: [] };

beforeAll(async () => {
  // Make sure schema is up to date.
  await prisma.$queryRawUnsafe('SELECT 1').catch(() => undefined);
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('multi-tenant isolation', () => {
  it('shows shared hardware and the signed-in organization hardware', async () => {
    const a = await ensureUser({ id: 'user-a', orgId: 'org-a', roles: ['admin'] });
    const b = await ensureUser({ id: 'user-b', orgId: 'org-b', roles: ['member'] });
    const bAdmin = await ensureUser({ id: 'user-b-admin', orgId: 'org-b', roles: ['admin'] });
    const shared = await prisma.catalogItem.create({ data: {
      name: 'Shared hinge', domain: 'hardware', type: 'base', catalogChannels: '["trade-only"]',
      defaultWidth: 30, defaultHeight: 30, defaultDepth: 30, defaultThick: 1,
    } });
    const privateItem = await prisma.catalogItem.create({ data: {
      name: 'Organization hinge', orgId: 'org-a', domain: 'hardware', type: 'base',
      defaultWidth: 30, defaultHeight: 30, defaultDepth: 30, defaultThick: 1,
    } });
    const aList = await request(app).get('/api/v1/catalog?domain=hardware').set('Authorization', `Bearer ${a.token}`);
    const bList = await request(app).get('/api/v1/catalog?domain=hardware').set('Authorization', `Bearer ${b.token}`);
    expect(aList.status).toBe(200);
    expect(bList.status).toBe(200);
    expect(aList.body.items.map((item: { id: string }) => item.id)).toContain(privateItem.id);
    expect(bList.body.items.map((item: { id: string }) => item.id)).not.toContain(privateItem.id);
    for (const list of [aList, bList]) {
      expect(list.body.items.map((item: { id: string }) => item.id)).toContain(shared.id);
    }
    const adminList = await request(app).get('/api/v1/catalog?domain=hardware&admin=all')
      .set('Authorization', `Bearer ${bAdmin.token}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.items.map((item: { id: string }) => item.id)).toContain(shared.id);
    expect(adminList.body.items.map((item: { id: string }) => item.id)).not.toContain(privateItem.id);
    const edit = await request(app).patch(`/api/v1/catalog/${shared.id}`)
      .set('Authorization', `Bearer ${bAdmin.token}`).send({ name: 'Changed hinge' });
    expect(edit.status).toBe(403);
  });

  it('only permits configured developers to publish shared hardware', async () => {
    const publisher = await ensureUser({ id: 'hardware-developer', orgId: 'org-a', roles: ['designer'] });
    const admin = await ensureUser({ id: 'org-admin', orgId: 'org-b', roles: ['admin'] });
    const item = {
      name: 'Developer-published hinge', domain: 'hardware', type: 'base',
      defaultWidth: 30, defaultHeight: 30, defaultDepth: 30, defaultThick: 1,
    };
    const publish = (token: string) => request(app).post('/api/v1/catalog')
      .set('Authorization', `Bearer ${token}`).send(item);
    expect((await publish(admin.token)).status).toBe(403);
    const created = await publish(publisher.token);
    expect(created.status).toBe(201);
    const row = await prisma.catalogItem.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(row.orgId).toBeNull();
  });

  it('Org A cannot read or update Org B designs', async () => {
    const a = await ensureUser({ id: 'user-a', orgId: 'org-a', roles: ['admin'] });
    const b = await ensureUser({ id: 'user-b', orgId: 'org-b', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ name: 'A only', state: sampleState });
    expect(created.status).toBe(201);

    // B should not see it in the list.
    const list = await request(app)
      .get('/api/v1/designs')
      .set('Authorization', `Bearer ${b.token}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(0);

    // B should not be able to GET it directly.
    const direct = await request(app)
      .get(`/api/v1/designs/${created.body.id}`)
      .set('Authorization', `Bearer ${b.token}`);
    expect(direct.status).toBe(404);

    // B should not be able to PUT it.
    const put = await request(app)
      .put(`/api/v1/designs/${created.body.id}`)
      .set('Authorization', `Bearer ${b.token}`)
      .send({ state: sampleState });
    expect(put.status).toBe(404);

    // B should not be able to DELETE it.
    const del = await request(app)
      .delete(`/api/v1/designs/${created.body.id}`)
      .set('Authorization', `Bearer ${b.token}`);
    expect(del.status).toBe(404);
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/v1/designs');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects tokens signed with a wrong secret', async () => {
    const res = await request(app)
      .get('/api/v1/designs')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(res.status).toBe(401);
  });
});
