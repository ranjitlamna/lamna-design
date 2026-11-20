import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /designs/:id/factory-blocker (rev 11 P3)', () => {
  it('notifies org designers when production raises a blocker', async () => {
    const prod = await ensureUser({ id: 'prod-user', orgId: 'fb-org', roles: ['production'] });
    const designer = await ensureUser({ id: 'des-user', orgId: 'fb-org', roles: ['member'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${prod.token}`)
      .send({ name: 'Blocker author', state: { designName: 'T', rooms: [] } });
    expect(created.status).toBe(201);
    const designId = created.body.id as string;

    const res = await request(app)
      .post(`/api/v1/designs/${designId}/factory-blocker`)
      .set('Authorization', `Bearer ${prod.token}`)
      .send({
        station: 'edge-banding',
        panelIdentifier: 'K1-S3-L',
        message: 'Grain mismatch — re-export PGMX',
      });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true, notified: 1 });

    const rows = await prisma.notification.findMany({
      where: { orgId: prod.orgId, userId: designer.id, kind: 'factory.comment' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toContain('edge-banding');
    expect(rows[0]?.href).toContain(`/designs/${designId}`);
  });

  it('rejects non-production roles', async () => {
    const member = await ensureUser({ id: 'mem-user', orgId: 'fb-org2', roles: ['member'] });
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ name: 'X', state: { designName: 'X', rooms: [] } });
    const designId = created.body.id as string;

    const res = await request(app)
      .post(`/api/v1/designs/${designId}/factory-blocker`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ station: 'assembly', message: 'test' });

    expect(res.status).toBe(403);
  });
});
