import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

const state = {
  designName: 'Lock me',
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, height: 2700, thickness: 150 }],
      modules: [],
    },
  ],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('review/print workflow lock', () => {
  it('blocks content writes until the holder or an admin unlocks', async () => {
    const owner = await ensureUser({ id: 'wl-owner', orgId: 'wl-org', roles: ['designer'] });
    const other = await ensureUser({ id: 'wl-other', orgId: 'wl-org', roles: ['designer'] });
    const admin = await ensureUser({ id: 'wl-admin', orgId: 'wl-org', roles: ['admin'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Lock me', state });
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    const locked = await request(app)
      .post(`/api/v1/designs/${id}/workflow-lock`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ reason: 'review' });
    expect(locked.status).toBe(200);
    expect(locked.body.workflowLock).toBe('review');
    expect(locked.body.workflowLockIsMine).toBe(true);
    expect(locked.body.lockedByUserId).toBeNull();

    const put = await request(app)
      .put(`/api/v1/designs/${id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .set('If-Match', 'W/"1"')
      .send({ state: { ...state, designName: 'Changed' } });
    expect(put.status).toBe(423);
    expect(put.body.error.code).toBe('WORKFLOW_LOCKED');

    const world = await request(app)
      .patch(`/api/v1/designs/${id}/world`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ unit: 'cm' });
    expect(world.status).toBe(423);

    const versions = await request(app)
      .get(`/api/v1/designs/${id}/versions`)
      .set('Authorization', `Bearer ${owner.token}`);
    const v1 = versions.body.items[0].id as string;
    const restore = await request(app)
      .post(`/api/v1/designs/${id}/restore/${v1}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(restore.status).toBe(423);

    const stage = await request(app)
      .patch(`/api/v1/designs/${id}/pipeline-stage`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ pipelineStage: 'review' });
    expect(stage.status).toBe(200);

    const stranger = await request(app)
      .delete(`/api/v1/designs/${id}/workflow-lock`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(stranger.status).toBe(403);

    const still = await request(app)
      .get(`/api/v1/designs/${id}/lock`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(still.body.workflowLock).toBe('review');
    expect(still.body.workflowLockIsMine).toBe(false);
    expect(still.body.isMine).toBe(false);

    const unlocked = await request(app)
      .delete(`/api/v1/designs/${id}/workflow-lock`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.workflowLock).toBeNull();

    const saved = await request(app)
      .put(`/api/v1/designs/${id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .set('If-Match', 'W/"1"')
      .send({ state: { ...state, designName: 'Changed' } });
    expect(saved.status).toBe(200);
    expect(saved.body.currentRevision).toBe(2);
  });
});
