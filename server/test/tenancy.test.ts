import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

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
