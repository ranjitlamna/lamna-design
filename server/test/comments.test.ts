import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

const minimalState = {
  designName: 'Commented',
  rooms: [{ id: 'r1', name: 'Room', walls: [], modules: [] }],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('design comments (T7.2/T7.3)', () => {
  it('CRUD + org isolation + factory anchor fields', async () => {
    const user = await ensureUser({ id: 'u-c1', orgId: 'o-c1', roles: ['member'] });
    const other = await ensureUser({ id: 'u-c2', orgId: 'o-c2', roles: ['member'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'With comments', state: minimalState });
    expect(created.status).toBe(201);
    const designId = created.body.id as string;

    const post = await request(app)
      .post('/api/v1/comments')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        designId,
        body: 'Check edge band on left',
        anchorRoomId: 'r1',
        anchorX: 1200,
        anchorY: 800,
        sceneId: 'scene-1',
        cameraJson: JSON.stringify({
          id: 'c1',
          name: 'View',
          position: [1, 2, 3],
          target: [0, 0, 0],
          fov: 45,
        }),
        anchorCutlistPanel: 'Side Panel L',
        anchorWorkOrderId: 'wo-abc123',
      });
    expect(post.status).toBe(201);
    expect(post.body.threadId).toBe(post.body.id);
    expect(post.body.anchorCutlistPanel).toBe('Side Panel L');

    const list = await request(app)
      .get('/api/v1/comments')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ designId });
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);

    const commentId = post.body.id as string;
    const patch = await request(app)
      .patch(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ resolved: true });
    expect(patch.status).toBe(200);
    expect(patch.body.resolved).toBe(true);

    const foreignList = await request(app)
      .get('/api/v1/comments')
      .set('Authorization', `Bearer ${other.token}`)
      .query({ designId });
    expect(foreignList.status).toBe(200);
    expect(foreignList.body.items).toHaveLength(0);

    const foreignPatch = await request(app)
      .patch(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ body: 'hacked' });
    expect(foreignPatch.status).toBe(404);

    const del = await request(app)
      .delete(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(del.status).toBe(204);
  });
});
