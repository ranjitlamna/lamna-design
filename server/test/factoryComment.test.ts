import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { ensureUser, resetDatabase } from './helpers.js';

const app = createApp();
const WEBHOOK_SECRET = 'test-webhook-secret-factory';

const minimalState = {
  designName: 'Blocker notify',
  rooms: [{ id: 'r1', name: 'Kitchen', walls: [], modules: [] }],
};

function postPlusEvent(body: Record<string, unknown>, secret = WEBHOOK_SECRET) {
  return request(app)
    .post('/api/v1/integrations/lamnaplus/events')
    .set('x-lamna-webhook-secret', secret)
    .send(body);
}

beforeEach(async () => {
  process.env.LAMNAPLUS_WEBHOOK_SECRET = WEBHOOK_SECRET;
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('factory.station.blocker Plus webhook (integration)', () => {
  it('creates factory.comment notification for org with linked design', async () => {
    const user = await ensureUser({ id: 'fb-user', orgId: 'fb-org', roles: ['member'] });

    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Blocker test', state: minimalState });
    expect(created.status).toBe(201);
    const designId = created.body.id as string;

    await prisma.design.update({
      where: { id: designId },
      data: { lamnaPlusProjectId: '99' },
    });

    const res = await postPlusEvent({
      event: 'factory.station.blocker',
      lamnaPlusProjectId: 99,
      occurredAt: new Date().toISOString(),
      data: {
        station: 'edge-banding',
        panelIdentifier: 'K1-S3-L',
        message: 'Grain mismatch — re-export PGMX',
      },
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, delivered: 1 });

    const rows = await prisma.notification.findMany({
      where: { orgId: user.orgId, userId: user.id, kind: 'factory.comment' },
      orderBy: { createdAt: 'desc' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toContain('edge-banding');
    expect(rows[0]?.body).toContain('K1-S3-L');
    expect(rows[0]?.href).toContain(`/designs/${designId}`);
    expect(rows[0]?.href).toContain('outputs-hub');

    const feed = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${user.token}`);
    expect(feed.status).toBe(200);
    expect(feed.body.items.some((n: { kind: string }) => n.kind === 'factory.comment')).toBe(true);
  });

  it('rejects invalid webhook secret', async () => {
    const res = await postPlusEvent(
      { event: 'factory.station.blocker', lamnaPlusProjectId: 1, data: {} },
      'wrong-secret'
    );
    expect(res.status).toBe(401);
  });

  it('accepts but delivers 0 when no design linked to project', async () => {
    const res = await postPlusEvent({
      event: 'factory.station.blocker',
      lamnaPlusProjectId: 999_999,
      data: { station: 'assembly', message: 'No linked design' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, delivered: 0 });
    const count = await prisma.notification.count({ where: { kind: 'factory.comment' } });
    expect(count).toBe(0);
  });
});
