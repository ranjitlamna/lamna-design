import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/db.js';
import { enqueueRender } from '../src/services/render-queue.service.js';
import { computeRenderCreditCost } from '../src/services/render-pricing.service.js';
import { snapshotCabinetMaps } from '../src/services/render-cabinet-maps.js';
import { ensureUser, type TestUser } from './helpers.js';
import { kitchenState } from './risks/helpers.js';

vi.mock('../src/services/render-queue.service.js', async original => ({
  ...await original<typeof import('../src/services/render-queue.service.js')>(), enqueueRender: vi.fn(),
}));
vi.mock('../src/services/render-cabinet-maps.js', async original => ({
  ...await original<typeof import('../src/services/render-cabinet-maps.js')>(), snapshotCabinetMaps: vi.fn(),
}));

const app = createApp(), priorBlender = env.BLENDER_PATH;
const camera = { pos: [1, 3, 1], target: [1, 0, 1], fovDeg: 48 };
const softbox = { ambientPercent: 12, widthMm: 500, heightMm: 800, sideMm: 0, forwardMm: 0, riseMm: 180, reflections: true };
const lighting = { cyclesProof: true, autoExposure: true, exposure: .5, presentationFill: true, softbox };
let user: TestUser, designId: string, versionId: string, proofId: string, ordinaryId: string, legacyProofId: string;
const originalMaps = { 'White Laminate': { roughness: 'a'.repeat(64) + '.png' } };
const laminateMaps = { '471': { normal: 'c'.repeat(64) + '.png' } };
const worktopMaps = { slab: { albedo: 'd'.repeat(64) + '.jpg', roughness: 'e'.repeat(64) + '.png' } };

const finalize = (extra: object = {}) => request(app).post('/api/v1/render').set('Authorization', 'Bearer ' + user.token)
  .send({ designId, sourceStillId: proofId, useSourceRevision: true, finalizeLightingProof: true, kind: 'still_hd', ...extra });

beforeAll(async () => {
  env.BLENDER_PATH = 'test-renderer';
  const key = randomUUID();
  user = await ensureUser({ id: key, orgId: 'proof-' + key });
  await prisma.renderCredits.create({ data: { orgId: user.orgId, balance: 100 } });
  const design = await request(app).post('/api/v1/designs').set('Authorization', 'Bearer ' + user.token)
    .send({ name: 'Proof final', state: kitchenState([600]) }).expect(201);
  designId = design.body.id;
  versionId = (await prisma.design.findUniqueOrThrow({ where: { id: designId } })).currentVersionId!;
  const source = (isProof: boolean, pinned = true) => prisma.renderJob.create({ data: {
    orgId: user.orgId, designId, createdByUserId: user.id, kind: 'still_hd', status: 'done', creditCost: 0,
    outputUrl: '/uploads/renders/proof.png', payload: { kind: 'still_hd', engine: 'cycles-cpu', designVersionId: versionId,
      designRevision: 1, roomId: 'room-1', camera, lighting: { ...lighting, cyclesProof: isProof }, stillFormat: 'landscape',
      stillFocus: { apertureFStop: 4, distanceM: 1.2 }, catalogueSwatches: { '471': 'frozen.jpg' },
      ...(pinned && { cabinetMapSnapshot: originalMaps, laminateMapSnapshot: laminateMaps, worktopMapSnapshot: worktopMaps }),
      meteredExposure: 2.73, softboxMeter: { watts: .24, mode: 'metered' } },
  } });
  proofId = (await source(true)).id;
  legacyProofId = (await source(true, false)).id;
  ordinaryId = (await source(false)).id;
  await request(app).put('/api/v1/designs/' + designId).set('Authorization', 'Bearer ' + user.token)
    .send({ state: kitchenState([1200]) }).expect(200);
});

afterAll(() => { env.BLENDER_PATH = priorBlender; });

it('queues a high-detail still at the normal price and keeps the original revision and evaluated lighting', async () => {
  const job = await finalize().expect(202);
  expect(job.body.payload).toMatchObject({ camera, designVersionId: versionId, designRevision: 1, sourceStillId: proofId,
    catalogueSwatches: { '471': 'frozen.jpg' }, stillFocus: { apertureFStop: 4, distanceM: 1.2 },
    lighting: { exposure: 2.73, cyclesDetail: true, softbox: { fixedPowerW: .24 } } });
  expect(job.body.creditCost).toBe(computeRenderCreditCost({ kind: 'still_hd', engine: 'cycles-cpu' }));
  expect(job.body.payload.lighting).not.toHaveProperty('cyclesProof');
  expect(job.body.payload.lighting).not.toHaveProperty('autoExposure');
  expect(job.body.payload.lighting.softbox).not.toHaveProperty('ambientPercent');
  expect(job.body.payload.cabinetMapSnapshot).toEqual(originalMaps);
  expect(job.body.payload.laminateMapSnapshot).toEqual(laminateMaps);
  expect(job.body.payload.worktopMapSnapshot).toEqual(worktopMaps);
  expect(job.body.payload).not.toHaveProperty('cabinetMapsRefreshed');
  expect(snapshotCabinetMaps).not.toHaveBeenCalled();
  expect(enqueueRender).toHaveBeenCalledWith(expect.objectContaining({ engine: 'cycles-cpu', designVersionId: versionId,
    lighting: job.body.payload.lighting }));
  expect((await prisma.renderJob.findUniqueOrThrow({ where: { id: proofId } })).payload).toMatchObject({ lighting });
});

it('discloses the current cabinet maps used when promoting a legacy proof', async () => {
  const refreshedMaps = { 'White Laminate': { roughness: 'b'.repeat(64) + '.png' } };
  vi.mocked(snapshotCabinetMaps).mockResolvedValueOnce(refreshedMaps);
  const job = await finalize({ sourceStillId: legacyProofId }).expect(202);
  expect(job.body.payload).toMatchObject({ sourceStillId: legacyProofId, designVersionId: versionId,
    cabinetMapSnapshot: refreshedMaps, cabinetMapsRefreshed: true });
  expect(job.body.payload).not.toHaveProperty('laminateMapSnapshot');
  expect(snapshotCabinetMaps).toHaveBeenCalledWith(user.orgId, expect.any(Array));
});

it('rejects non-proof stills, new revisions, engine changes and combined recovery', async () => {
  const before = vi.mocked(enqueueRender).mock.calls.length;
  await finalize({ sourceStillId: ordinaryId }).expect(400);
  await finalize({ useSourceRevision: false }).expect(400);
  await finalize({ engine: 'eevee' }).expect(400);
  await finalize({ recoverMissingSwatches: true }).expect(400);
  expect(vi.mocked(enqueueRender).mock.calls).toHaveLength(before);
});
