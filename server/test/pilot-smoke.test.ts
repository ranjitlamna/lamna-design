/**
 * G1 pilot smoke — API chain (staging checklist automated):
 * design → publish WO → coverage with drift + withDiff → CNC bundle attach
 * → render enqueue → simulate failure → retry from stored payload.
 */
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

const baseState = {
  designName: 'Pilot smoke',
  rooms: [{ id: 'r1', name: 'Room', walls: [wallSeed('w1')], modules: [] }],
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('pilot smoke (G1 gate)', () => {
  it(
    'runs design → WO → coverage/diff → CNC bundle → render retry',
    async () => {
      const user = await ensureUser({ id: 'pilot-u1', orgId: 'pilot-o1', roles: ['admin'] });
      const auth = { Authorization: `Bearer ${user.token}` };

      const created = await request(app)
        .post('/api/v1/designs')
        .set(auth)
        .send({ name: 'Pilot design', state: baseState });
      expect(created.status).toBe(201);
      const designId = created.body.id as string;
      const etag = created.headers.etag as string;

      const woRes = await request(app)
        .post('/api/v1/work-orders')
        .set(auth)
        .send({ designId, notes: 'pilot' });
      expect(woRes.status).toBe(201);
      const woId = woRes.body.id as string;
      expect(woRes.body.pinnedDesignRevision).toBe(1);

      const bump = await request(app)
        .put(`/api/v1/designs/${designId}`)
        .set(auth)
        .set('If-Match', etag)
        .send({ state: { ...baseState, designName: 'Pilot smoke v2' } });
      expect(bump.status).toBe(200);
      expect(bump.body.currentRevision).toBe(2);

      const cov = await request(app)
        .get(`/api/v1/work-orders/${woId}/coverage`)
        .query({ withDiff: '1' })
        .set(auth);
      expect(cov.status).toBe(200);
      expect(cov.body.drift).toBe(true);
      expect(cov.body.pinnedRevision).toBe(1);
      expect(cov.body.liveRevision).toBe(2);
      expect(cov.body.rowDiff).toBeDefined();
      expect(Array.isArray(cov.body.rowDiff.changed)).toBe(true);

      const cnc = await request(app)
        .post(`/api/v1/work-orders/${woId}/cnc-bundle`)
        .set(auth)
        .send({});
      expect(cnc.status).toBe(201);
      const artifacts = JSON.parse((cnc.body.artifacts as string) || '[]') as Array<{ kind: string }>;
      expect(artifacts.some((a) => a.kind === 'cnc_bundle')).toBe(true);

      const render = await request(app)
        .post('/api/v1/render')
        .set(auth)
        .send({ designId, kind: 'still_4k', engine: 'eevee' });
      expect(render.status).toBe(202);
      const job1Id = render.body.id as string;
      expect(render.body.payload).toMatchObject({ kind: 'still_4k', engine: 'eevee' });

      await sleep(2100);
      const j1 = await prisma.renderJob.findUnique({ where: { id: job1Id } });
      expect(j1?.status).toBe('done');

      await prisma.renderJob.update({
        where: { id: job1Id },
        data: { status: 'failed', error: 'pilot-smoke: forced failure for retry path' },
      });

      const retry = await request(app).post(`/api/v1/render/${job1Id}/retry`).set(auth);
      expect(retry.status).toBe(202);
      const job2Id = retry.body.id as string;
      expect(job2Id).not.toBe(job1Id);
      expect(retry.body.status).toBe('queued');
      expect(retry.body.payload).toMatchObject({ kind: 'still_4k', engine: 'eevee' });

      await sleep(2100);
      const j2 = await prisma.renderJob.findUnique({ where: { id: job2Id } });
      expect(j2?.status).toBe('done');

      // IV-V0 — Outputs Hub uses the same production-designs list as verify/publish.
      const pdList = await request(app).get('/api/v1/production-designs').set(auth);
      expect(pdList.status).toBe(200);
      expect(Array.isArray(pdList.body.items)).toBe(true);
    },
    25_000
  );
});
