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

const multiRoomState = {
  designName: 'Multi-room',
  rooms: [
    { id: 'r1', name: 'Kitchen', walls: [wallSeed('w1')], modules: [] },
    { id: 'r2', name: 'Bedroom', walls: [wallSeed('w2')], modules: [] },
    { id: 'r3', name: 'Living', walls: [wallSeed('w3')], modules: [] },
  ],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('design versioning + multi-room round trip', () => {
  it('persists every room and supports restore', async () => {
    const user = await ensureUser({ id: 'u1', orgId: 'o1', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'My design', state: multiRoomState });
    expect(created.status).toBe(201);
    expect(created.body.state.rooms).toHaveLength(3);
    expect(created.body.currentRevision).toBe(1);
    expect(created.headers.etag).toMatch(/"1"/);

    const detail = await request(app)
      .get(`/api/v1/designs/${created.body.id}`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(detail.body.state.rooms).toHaveLength(3);

    // Update succeeds when If-Match matches
    const update = await request(app)
      .put(`/api/v1/designs/${created.body.id}`)
      .set('Authorization', `Bearer ${user.token}`)
      .set('If-Match', 'W/"1"')
      .send({ state: { ...multiRoomState, designName: 'Renamed' } });
    expect(update.status).toBe(200);
    expect(update.body.currentRevision).toBe(2);

    // Update with stale If-Match fails 412
    const stale = await request(app)
      .put(`/api/v1/designs/${created.body.id}`)
      .set('Authorization', `Bearer ${user.token}`)
      .set('If-Match', 'W/"1"')
      .send({ state: multiRoomState });
    expect(stale.status).toBe(412);

    // Versions list contains both revisions
    const versions = await request(app)
      .get(`/api/v1/designs/${created.body.id}/versions`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(versions.body.items).toHaveLength(2);
    expect(versions.body.items[0].revision).toBe(2);

    // Restore version 1 -> creates revision 3 with original state
    const v1 = versions.body.items[1];
    const restored = await request(app)
      .post(`/api/v1/designs/${created.body.id}/restore/${v1.id}`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(restored.status).toBe(200);
    expect(restored.body.currentRevision).toBe(3);
    // Create always sets state.designName from the design `name` (rev 1 snapshot).
    expect(restored.body.state.designName).toBe('My design');
  });

  it('sets state.designName from design name on create', async () => {
    const user = await ensureUser({ id: 'u2', orgId: 'o2', roles: ['admin'] });
    const res = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        name: 'Living room v1',
        state: { designName: 'Untitled', rooms: [{ id: 'r1', name: 'Room', walls: [wallSeed('w1')], modules: [] }] },
      });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Living room v1');
    expect(res.body.state.designName).toBe('Living room v1');
  });

  it('rejects an oversized payload', async () => {
    const user = await ensureUser({ id: 'u-big', orgId: 'o-big', roles: ['admin'] });
    // 10mb of garbage exceeds the 5mb default body limit
    const big = 'x'.repeat(10 * 1024 * 1024);
    const res = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: big });
    expect([413, 400, 422]).toContain(res.status);
  });
});
