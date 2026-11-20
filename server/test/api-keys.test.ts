import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

beforeAll(async () => {
  await prisma.$queryRawUnsafe('SELECT 1').catch(() => undefined);
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('X1 API keys', () => {
  it('mints lmk_ key, authenticates /me, revoke 401s', async () => {
    const admin = await ensureUser({ id: 'ak-admin', orgId: 'org-ak', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/admin/api-keys')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'CI bot' });
    expect(created.status).toBe(201);
    expect(created.body.key).toMatch(/^lmk_/);
    expect(created.body.prefix).toMatch(/^lmk_/);
    const raw = created.body.key as string;

    const me = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${raw}`);
    expect(me.status).toBe(200);
    expect(me.body.user.orgId).toBe('org-ak');
    expect(me.body.user.apiKeyId).toBe(created.body.id);

    const list = await request(app)
      .get('/api/v1/admin/api-keys')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(list.status).toBe(200);
    expect(list.body.items[0].key).toBeUndefined();

    const revoked = await request(app)
      .post(`/api/v1/admin/api-keys/${created.body.id}/revoke`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(revoked.status).toBe(200);

    const dead = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${raw}`);
    expect(dead.status).toBe(401);
  });

  it('read-only key cannot POST', async () => {
    const admin = await ensureUser({ id: 'ak-admin2', orgId: 'org-ak2', roles: ['admin'] });
    const created = await request(app)
      .post('/api/v1/admin/api-keys')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'reader', scopes: ['read'] });
    expect(created.status).toBe(201);

    const denied = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${created.body.key}`)
      .send({ name: 'Nope', state: { designName: 'Nope', rooms: [] } });
    expect(denied.status).toBe(403);
  });
});
