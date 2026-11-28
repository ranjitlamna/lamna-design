/**
 * Retire one disposable catalog variant and prove place, duplicate, and array are refused.
 * The parent sets DATABASE_URL to a database whose name contains "test".
 */
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { env } from '../src/config/env.js';

const app = createApp();
const orgId = 'replay-catalog-org';

function sign(id: string, roles: string[]) {
  return jwt.sign(
    { userId: id, email: id + '@lamna.test', roles, orgId },
    env.JWT_SECRET,
    { algorithm: env.JWT_ALGORITHM, expiresIn: '1h' },
  );
}

function module(id: string, catalogItemId: string) {
  return {
    id, type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 580, thick: 18,
    shelves: 0, drawers: 0, material: 'White', catalogItemId,
  };
}

async function main() {
  if (!env.DATABASE_URL.includes('review4_catalog_test')) throw new Error('refusing unexpected database');
  await prisma.org.create({ data: { id: orgId, name: 'Catalog replay' } });
  const item = await prisma.catalogItem.create({
    data: {
      orgId, name: 'Replay hinge variant', type: 'base', domain: 'hardware',
      defaultWidth: 100, defaultHeight: 40, defaultDepth: 20, defaultThick: 2,
      skuCode: 'REPLAY-HINGE',
    },
  });
  const admin = sign('catalog-admin', ['admin']);
  const designer = sign('catalog-designer', ['designer']);
  const state = {
    designName: 'Catalog replay',
    rooms: [{ id: 'room-1', name: 'Kitchen', walls: [], modules: [module('historical', item.id)] }],
  };
  const created = await request(app).post('/api/v1/designs').set('Authorization', `Bearer ${admin}`).send({ name: 'Catalog replay', state });
  if (created.status !== 201) throw new Error('create ' + created.status + ' ' + JSON.stringify(created.body).slice(0, 300));
  const designId = created.body.id as string;

  const denied = await request(app).patch(`/api/v1/catalog/${item.id}`).set('Authorization', `Bearer ${designer}`).send({ purchasingStatus: 'retired' });
  const retired = await request(app).patch(`/api/v1/catalog/${item.id}`).set('Authorization', `Bearer ${admin}`).send({ purchasingStatus: 'retired' });
  const reopened = await request(app).get(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`);
  const historical = reopened.body?.state?.rooms?.[0]?.modules?.[0];

  const place = await request(app).put(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`)
    .set('If-Match', `W/"${reopened.body.currentRevision}"`)
    .send({ state: { ...state, rooms: [{ ...state.rooms[0], modules: [module('historical', item.id), module('placed', item.id)] }] } });
  const current = await request(app).get(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`);
  const duplicate = await request(app).put(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`)
    .set('If-Match', `W/"${current.body.currentRevision}"`)
    .send({ state: { ...state, rooms: [{ ...state.rooms[0], modules: [module('historical', item.id), module('copy', item.id)] }] } });
  const again = await request(app).get(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`);
  const arrayed = await request(app).put(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`)
    .set('If-Match', `W/"${again.body.currentRevision}"`)
    .send({ state: { ...state, rooms: [{ ...state.rooms[0], modules: [module('historical', item.id), module('a1', item.id), module('a2', item.id)] }] } });
  const kept = await request(app).put(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${designer}`)
    .set('If-Match', `W/"${again.body.currentRevision}"`)
    .send({ state });

  const stored = await prisma.catalogItem.findUnique({ where: { id: item.id }, select: { placementDefaults: true } });
  console.log('CATALOG_RESULT ' + JSON.stringify({
    designerStatus: denied.status,
    adminStatus: retired.status,
    historicalId: historical?.id ?? null,
    historicalCatalogId: historical?.catalogItemId ?? null,
    placeStatus: place.status,
    duplicateStatus: duplicate.status,
    arrayStatus: arrayed.status,
    reopenStatus: kept.status,
    placementDefaults: stored?.placementDefaults ?? null,
    placeError: place.body?.message ?? place.body?.error ?? null,
  }));
}

main()
  .catch((err: unknown) => {
    console.log('CATALOG_RESULT ' + JSON.stringify({ ok: false, error: err instanceof Error ? err.message.slice(0, 800) : 'failed' }));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
