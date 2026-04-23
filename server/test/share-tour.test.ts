import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

const wallSeed = (id: string) => ({
  id,
  start: { x: 0, y: 0 },
  end: { x: 4000, y: 0 },
  height: 2700,
  thickness: 150,
});

const stateWithTour = {
  designName: 'Tourable',
  rooms: [{ id: 'r1', name: 'Kitchen', walls: [wallSeed('w1')], modules: [] }],
  tours: [
    {
      id: 'tour-walk',
      name: 'Walk',
      stops: [{ id: 's1', name: 'Kitchen', panoUrl: '/uploads/demo-pano.jpg' }],
    },
  ],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('tour share tokens', () => {
  it('mints a tour token and returns only that tour on the public endpoint', async () => {
    const user = await ensureUser({ id: 'u-tour', orgId: 'o-tour', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'With tour', state: stateWithTour });
    expect(created.status).toBe(201);
    const designId = created.body.id as string;

    const mint = await request(app)
      .post(`/api/v1/share/designs/${designId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ scope: 'tour', tourId: 'tour-walk', ttlSeconds: 3600 });
    expect(mint.status).toBe(201);
    expect(mint.body.scope).toBe('tour');
    const token = mint.body.token as string;

    const tourRes = await request(app).get(
      `/api/v1/share/designs/${designId}/tours/tour-walk?t=${encodeURIComponent(token)}`
    );
    expect(tourRes.status).toBe(200);
    expect(tourRes.body.tour.id).toBe('tour-walk');
    expect(tourRes.body.tour.stops).toHaveLength(1);
    expect(tourRes.body.state).toBeUndefined();

    const fullRes = await request(app).get(`/api/v1/share/designs/${designId}?t=${encodeURIComponent(token)}`);
    expect(fullRes.status).toBe(403);
  });

  it('rejects tour token on wrong tour id', async () => {
    const user = await ensureUser({ id: 'u-t2', orgId: 'o-t2', roles: ['admin'] });
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'X', state: stateWithTour });
    const designId = created.body.id as string;
    const mint = await request(app)
      .post(`/api/v1/share/designs/${designId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ scope: 'tour', tourId: 'tour-walk' });
    const token = mint.body.token as string;

    const wrong = await request(app).get(
      `/api/v1/share/designs/${designId}/tours/other-tour?t=${encodeURIComponent(token)}`
    );
    expect(wrong.status).toBe(403);
  });
});
