import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/db.js';
import { snapshotRenderSwatches } from '../src/services/render-catalogue-swatches.js';
import { ensureUser, type TestUser } from './helpers.js';
import { kitchenState } from './risks/helpers.js';

vi.mock('../src/services/render-catalogue-swatches.js', async orig => ({
  ...await orig<typeof import('../src/services/render-catalogue-swatches.js')>(), snapshotRenderSwatches: vi.fn(),
}));
vi.mock('../src/services/render-queue.service.js', async orig => ({
  ...await orig<typeof import('../src/services/render-queue.service.js')>(), enqueueRender: vi.fn(),
}));

const app = createApp(), previousBlender = env.BLENDER_PATH;
const camera = { pos: [1, 3, 1], target: [1, 0, 1], fovDeg: 48 };
const missing = [{ id: 7, name: 'A' }, { id: 150, name: 'B' }];
let user: TestUser, designId: string, versionId: string, sourceStillId: string;
const recover = (extra: object = {}) => request(app).post('/api/v1/render').set('Authorization', 'Bearer ' + user.token)
  .send({ designId, sourceStillId, useSourceRevision: true, kind: 'still_4k', recoverMissingSwatches: true, ...extra });

beforeAll(async () => {
  env.BLENDER_PATH = 'test-renderer';
  const key = randomUUID();
  user = await ensureUser({ id: key, orgId: 'swatches-' + key });
  await prisma.renderCredits.create({ data: { orgId: user.orgId, balance: 100 } });
  const design = await request(app).post('/api/v1/designs').set('Authorization', 'Bearer ' + user.token)
    .send({ name: 'Swatch recovery', state: kitchenState([600]) }).expect(201);
  designId = design.body.id;
  versionId = (await prisma.design.findUniqueOrThrow({ where: { id: designId } })).currentVersionId!;
  const source = await prisma.renderJob.create({ data: { orgId: user.orgId, designId, createdByUserId: user.id,
    kind: 'still_4k', status: 'done', creditCost: 0, outputUrl: '/uploads/renders/source.png',
    payload: { kind: 'still_4k', engine: 'cycles-cpu', designVersionId: versionId, designRevision: 1,
      roomId: 'room-1', camera, lighting: { exposure: 2 }, catalogueSwatches: { '471': 'pinned.jpg' }, unavailableSwatches: missing },
  } });
  sourceStillId = source.id;
  await request(app).put('/api/v1/designs/' + designId).set('Authorization', 'Bearer ' + user.token)
    .send({ state: kitchenState([1200]) }).expect(200);
});
afterAll(() => { env.BLENDER_PATH = previousBlender; });

it('does not queue a paid job or debit when even one requested image is still missing', async () => {
  vi.mocked(snapshotRenderSwatches).mockResolvedValue({ '150': 'recovered.jpg' });
  const balance = await prisma.renderCredits.findUniqueOrThrow({ where: { orgId: user.orgId } });
  await recover().expect(409);
  expect(vi.mocked(snapshotRenderSwatches).mock.lastCall?.[1]).toEqual([7, 150]);
  expect(await prisma.renderJob.count({ where: { designId } })).toBe(1);
  expect((await prisma.renderCredits.findUniqueOrThrow({ where: { orgId: user.orgId } })).balance).toBe(balance.balance);
});
it('recovers only the selected ID on the approved revision and leaves unresolved finishes labelled', async () => {
  vi.mocked(snapshotRenderSwatches).mockResolvedValue({ '150': 'recovered.jpg' });
  const job = await recover({ recoverSwatchId: 150 }).expect(202);
  expect(vi.mocked(snapshotRenderSwatches).mock.lastCall?.[1]).toEqual([150]);
  expect(job.body.payload).toMatchObject({ camera, designVersionId: versionId, designRevision: 1, lighting: { exposure: 2 },
    catalogueSwatches: { '471': 'pinned.jpg', '150': 'recovered.jpg' }, unavailableSwatches: [missing[0]] });
  expect((await prisma.renderJob.findUniqueOrThrow({ where: { id: sourceStillId } })).payload)
    .toMatchObject({ catalogueSwatches: { '471': 'pinned.jpg' }, unavailableSwatches: missing });
});
it('rejects unrelated IDs, different engines and recovery on the latest revision', async () => {
  vi.mocked(snapshotRenderSwatches).mockClear();
  await recover({ recoverSwatchId: 471 }).expect(409);
  await recover({ engine: 'eevee' }).expect(400);
  await recover({ useSourceRevision: false }).expect(400);
  expect(snapshotRenderSwatches).not.toHaveBeenCalled();
});
