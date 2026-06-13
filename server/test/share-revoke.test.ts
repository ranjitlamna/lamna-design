import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

const minimalState = {
  designName: 'Shareable',
  rooms: [{ id: 'r1', name: 'Room', walls: [], modules: [] }],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('share token revoke (T7.1)', () => {
  it('mints via POST /designs/:id/share-links and rejects revoked token on public GET', async () => {
    const user = await ensureUser({ id: 'u-rev', orgId: 'o-rev', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Revoke test', state: minimalState });
    expect(created.status).toBe(201);
    const designId = created.body.id as string;

    const mint = await request(app)
      .post(`/api/v1/designs/${designId}/share-links`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ scope: 'preview', ttlSeconds: 3600 });
    expect(mint.status).toBe(201);
    const token = mint.body.token as string;

    const ok = await request(app).get(
      `/api/v1/share/designs/${designId}?t=${encodeURIComponent(token)}`
    );
    expect(ok.status).toBe(200);
    expect(ok.body.id).toBe(designId);

    const revoke = await request(app)
      .post(`/api/v1/share/designs/${designId}/revoke`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ token });
    expect(revoke.status).toBe(204);

    const blocked = await request(app).get(
      `/api/v1/share/designs/${designId}?t=${encodeURIComponent(token)}`
    );
    expect(blocked.status).toBe(403);
  });

  it('rejects revoke from another org', async () => {
    const owner = await ensureUser({ id: 'u-own', orgId: 'o-own', roles: ['admin'] });
    const outsider = await ensureUser({ id: 'u-out', orgId: 'o-out', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Private', state: minimalState });
    const designId = created.body.id as string;

    const mint = await request(app)
      .post(`/api/v1/share/designs/${designId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ scope: 'preview' });
    const token = mint.body.token as string;

    const revoke = await request(app)
      .post(`/api/v1/share/designs/${designId}/revoke`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ token });
    expect(revoke.status).toBe(404);
  });
});
