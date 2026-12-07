import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { PNG } from 'pngjs';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { env } from '../../config/env.js';
import { saveCabinetSurfaceMap, validCabinetSurfaceMap } from '../../lib/cabinetSurfaceMap.js';
import { errorHandler } from '../../middleware/error-handler.js';
import render from './render.js';
import { applyPinnedCabinetMaps, applyPinnedFloorFinish, projectStateToScene, renderWithBlender } from '../../services/blender-renderer.js';
import { snapshotCabinetMaps } from '../../services/render-cabinet-maps.js';
import { renderSwatchPath } from '../../services/render-catalogue-swatches.js';
import { registerCataloguePhotoSpan } from '../../services/catalogue-photo-span.js';
import { readShotBlendReceipt, shotBlendPath } from '../../services/render-shot-blend.js';

const mocks = vi.hoisted(() => ({
  findDesign: vi.fn(),
  findProject: vi.fn(),
  findVersion: vi.fn(),
  findProof: vi.fn(),
  findQueuedJob: vi.fn(),
  findMaterials: vi.fn(),
  listLpMaterials: vi.fn(),
  readSwatch: vi.fn(),
  enqueue: vi.fn(),
}));

vi.mock('../../db.js', () => {
  const prisma = {
    design: { findFirst: mocks.findDesign },
    project: { findFirst: mocks.findProject },
    designVersion: { findFirst: mocks.findVersion },
    material: { findMany: mocks.findMaterials },
    renderCredits: { findUnique: async () => ({ balance: 100 }), update: async () => ({}) },
    renderJob: {
      findUnique: mocks.findQueuedJob,
      aggregate: async () => ({ _sum: { creditCost: 0 } }),
      findFirst: mocks.findProof,
      create: async <T,>({ data }: { data: T }) => ({ ...data, id: 'mock-final' }),
    },
    $executeRaw: async () => 0,
    $transaction: async (run: (tx: unknown) => unknown) => run(prisma),
  };
  return { prisma };
});
vi.mock('../../services/render-queue.service.js', () => ({
  enqueueRender: mocks.enqueue,
  assertOrgRenderCapacity: vi.fn(),
  reapStaleRenderJobs: vi.fn(),
}));
vi.mock('../../services/audit.service.js', () => ({ record: vi.fn() }));
vi.mock('../../services/lamnaplus-cutlist.service.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../services/lamnaplus-cutlist.service.js')>(),
  listMaterialsForProject: mocks.listLpMaterials,
  readLaminateSwatch: mocks.readSwatch,
}));

const orgId = 'fixture-org';
const materialId = 'fixture-material';
const materialName = 'Fixture White';
const designId = 'fixture-design';
const versionId = 'proof-version';
const roomId = 'fixture-kitchen';
const camera = { pos: [1, 3, 1], target: [1, 0, 1], fovDeg: 48 };

const pinnedState = JSON.stringify({
  rooms: [{
    id: roomId, walls: [], modules: [{
      id: 'base', type: 'base', x: 400, y: 400, width: 600, height: 720, depth: 580,
      thick: 18, shelves: 1, drawers: 0, material: materialName,
      shutter: { enabled: true, type: 'single', material: materialName },
    }],
    moduleStyles: [{ moduleId: 'base', doorStyle: 'shaker' }],
  }],
});

function normalMap(red: number) {
  const image = new PNG({ width: 1, height: 1 });
  image.data.set([red, 128, 255, 255]);
  return PNG.sync.write(image);
}

function textureId(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex') + '.png';
}

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.user = { id: 'fixture-designer', orgId: req.header('x-fixture-org') ?? orgId, roles: ['designer'], token: 'fixture-token' };
  next();
});
app.use('/api/v1/render', render);
app.use(errorHandler);

function promote(sourceStillId: string, capture = false) {
  return request(app).post('/api/v1/render').send({
    designId, sourceStillId, kind: 'still_hd', useSourceRevision: true, finalizeLightingProof: true,
    ...(capture && { keepBlend: true, keepSceneLinear: true }),
  });
}

it.each(['blend', 'exr'] as const)('downloads a completed %s only when its receipt matches the private file', async format => {
  const previous = env.UPLOAD_DIR;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lamna-shot-blend-'));
  env.UPLOAD_DIR = dir;
  const shotId = 'fixture-captured-shot';
  const url = `/api/v1/render/${shotId}/export.${format}`;
  try {
    const file = shotBlendPath(shotId, format);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, 'first packed scene');
    const receipt = await readShotBlendReceipt(file);
    const payload = format === 'exr' ? { shotExr: receipt } : { shotBlend: receipt };
    mocks.findProof.mockImplementationOnce(async ({ where }) =>
      where.id === shotId && where.orgId === orgId ? { status: 'done', payload } : null);
    expect((await request(app).get(url).set('x-fixture-org', 'another-org')).status).toBe(404);
    expect(mocks.findProof).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: shotId, orgId: 'another-org' } }));
    mocks.findProof.mockResolvedValueOnce(null);
    expect((await request(app).get(url)).status).toBe(404);
    expect(mocks.findProof).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: shotId, orgId } }));

    mocks.findProof.mockResolvedValueOnce({ status: 'done', payload: {} });
    expect((await request(app).get(url)).status).toBe(409);
    mocks.findProof.mockResolvedValueOnce({ status: 'done', payload });
    const download = await request(app).get(url);
    expect(download.status).toBe(200);
    expect(download.headers['content-disposition']).toContain(`lamna-shot.${format}`);
    expect(download.headers['cache-control']).toBe('private, no-store');

    await writeFile(file, 'other packed scene'); // Same length, different digest.
    mocks.findProof.mockResolvedValueOnce({ status: 'done', payload });
    expect((await request(app).get(url)).status).toBe(409);
    await rm(file);
    mocks.findProof.mockResolvedValueOnce({ status: 'done', payload });
    expect((await request(app).get(url)).status).toBe(409);
  } finally {
    env.UPLOAD_DIR = previous;
    await rm(dir, { force: true, recursive: true });
  }
});

it('resolves saved tape from a directly linked LamnaPlus project in the caller organisation', async () => {
  vi.clearAllMocks();
  const originalUploadDir = env.UPLOAD_DIR;
  const originalBlender = env.BLENDER_PATH;
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'lamna-direct-project-tape-'));
  env.UPLOAD_DIR = uploadDir;
  env.BLENDER_PATH = 'mocked-blender-worker';
  try {
    const design = { id: designId, project: null, projectId: null, lamnaPlusProjectId: '124',
      currentVersionId: versionId, currentVersion: { revision: 3 } };
    const band = { id: 150, name: 'Fine Touch 701 SF' };
    const state = JSON.parse(pinnedState);
    state.rooms[0].modules[0].materialRule = { edgeBandCode: 'C1' };
    const photo = normalMap(95);
    const photoId = textureId(photo);
    mocks.findDesign.mockResolvedValue(design);
    mocks.findVersion.mockResolvedValue({ state: JSON.stringify(state) });
    mocks.findMaterials.mockResolvedValue([]);
    mocks.findProject.mockResolvedValue({ designSettings: { rules: [], bands: [{ code: 'C1', laminate: band }] } });
    mocks.readSwatch.mockResolvedValue({ bytes: photo, type: 'image/png' });
    const proof = await request(app).post('/api/v1/render').send({
      designId, roomId, camera, kind: 'still_hd', engine: 'cycles-cpu', lighting: { cyclesProof: true },
    });
    expect(proof.status).toBe(202);
    expect(proof.body.payload).toMatchObject({ edgeBandFinishes: { C1: band }, catalogueSwatches: { 150: photoId } });
    expect(mocks.findProject).toHaveBeenCalledWith({ where: { id: '124', orgId }, select: { designSettings: true } });
    expect(await readFile(renderSwatchPath(photoId))).toEqual(photo);
    mocks.findProject.mockClear();
    mocks.findProof.mockResolvedValue({ kind: 'still_hd', payload: proof.body.payload, outputUrl: '/uploads/proof.png' });
    const final = await promote(proof.body.id);
    expect(final.status).toBe(202);
    expect(final.body.payload).toMatchObject({ edgeBandFinishes: { C1: band }, catalogueSwatches: { 150: photoId } });
    expect(mocks.findProject).not.toHaveBeenCalled();
  } finally {
    env.UPLOAD_DIR = originalUploadDir;
    env.BLENDER_PATH = originalBlender;
    await rm(uploadDir, { recursive: true, force: true });
  }
});

it.each([false, true])('preserves the proof camera clip and exposure during promotion (capture: %s)', async capture => {
  vi.clearAllMocks();
  const originalBlender = env.BLENDER_PATH;
  env.BLENDER_PATH = 'mocked-blender-worker';
  try {
    mocks.findDesign.mockResolvedValue({ id: designId, projectId: null, currentVersionId: versionId });
    mocks.findVersion.mockResolvedValue({ state: JSON.stringify({ rooms: [{ id: roomId, name: 'Clip room', walls: [], modules: [] }] }) });
    const proof = await request(app).post('/api/v1/render').send({
      designId, roomId, camera, kind: 'still_hd', engine: 'cycles-cpu', useProjectMaterials: false,
      lighting: { cyclesProof: true, autoExposure: true }, nearClipM: 3.231969,
    });
    expect(proof.status).toBe(202);
    expect(proof.body.payload.cabinetPullBrushVersion).toBe(1);
    expect(proof.body.payload.camera).toMatchObject({ ...camera, nearClipM: 3.231969 });
    mocks.findProof.mockResolvedValue({ kind: 'still_hd', outputUrl: '/uploads/proof.png', payload: {
      ...proof.body.payload, cabinetPullBrushVersion: capture ? 1 : undefined, keepBlend: true, keepSceneLinear: true, meteredExposure: 1.65,
      shotBlend: { sha256: 'a'.repeat(64), bytes: 128 }, shotExr: { sha256: 'b'.repeat(64), bytes: 256 },
    } });

    const final = await request(app).post('/api/v1/render').send({
      designId, sourceStillId: proof.body.id, kind: 'still_hd', useSourceRevision: true, finalizeLightingProof: true,
      nearClipM: 9, ...(capture && { keepBlend: true, keepSceneLinear: true }),
    });
    expect(final.status).toBe(202);
    expect(final.body.payload.camera).toEqual(proof.body.payload.camera);
    expect(final.body.payload.cabinetPullBrushVersion).toBe(capture ? 1 : undefined);
    expect(final.body.payload.designVersionId).toBe(versionId);
    expect(final.body.payload.lighting).toEqual({ cyclesDetail: true, exposure: 1.65 });
    expect(final.body.payload.keepBlend).toBe(capture ? true : undefined);
    expect(final.body.payload.keepSceneLinear).toBe(capture ? true : undefined);
    expect(final.body.payload).not.toHaveProperty('shotBlend');
    expect(final.body.payload).not.toHaveProperty('shotExr');
  } finally {
    env.BLENDER_PATH = originalBlender;
  }
});

it.each([
  { kind: 'still_hd', engine: 'cycles-cpu', finalizeLightingProof: false },
  { kind: 'still_hd', engine: 'eevee', finalizeLightingProof: true },
  { kind: 'still_hd', engine: 'cycles-cpu', finalizeLightingProof: true, previewFallback: true },
  { kind: 'panorama_360', engine: 'cycles-cpu', finalizeLightingProof: true },
])('rejects capture on an ineligible saved shot (%j)', async ({ kind, engine, finalizeLightingProof, previewFallback }) => {
  vi.clearAllMocks();
  const originalBlender = env.BLENDER_PATH;
  env.BLENDER_PATH = 'mocked-blender-worker';
  try {
    mocks.findDesign.mockResolvedValue({ id: designId, currentVersionId: versionId });
    mocks.findVersion.mockResolvedValue({ state: pinnedState });
    mocks.findProof.mockResolvedValue({ kind, outputUrl: '/uploads/proof.png', payload: {
      kind, engine, previewFallback, roomId, camera, designVersionId: versionId, lighting: { cyclesProof: true },
    } });
    const response = await request(app).post('/api/v1/render').send({
      designId, kind, sourceStillId: 'proof', useSourceRevision: true, finalizeLightingProof,
      keepBlend: true, keepSceneLinear: true,
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(mocks.enqueue).not.toHaveBeenCalled();
  } finally {
    env.BLENDER_PATH = originalBlender;
  }
});

it.each([
  ['mocked-blender-worker', 'eevee'],
  ['', 'cycles-cpu'],
])('rejects a rated pane when native Cycles is unavailable (%s, %s)', async (blender, engine) => {
  vi.clearAllMocks();
  const originalBlender = env.BLENDER_PATH;
  env.BLENDER_PATH = blender;
  try {
    mocks.findDesign.mockResolvedValue({ id: designId, projectId: null, currentVersionId: versionId });
    mocks.findVersion.mockResolvedValue({ state: JSON.stringify({ rooms: [{
      id: roomId, name: 'Window room', modules: [],
      walls: [{ id: 'wall', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, height: 2700, thickness: 120 }],
      windows: [{ id: 'window', wallId: 'wall', position: 600, width: 1000, height: 900, glazing: 'rated-clear-t70-v1' }],
    }] }) });
    const response = await request(app).post('/api/v1/render').send({
      designId, roomId, camera, kind: 'still_hd', engine, useProjectMaterials: false,
    });
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).toContain('Rated clear glazing requires the native Cycles renderer.');
    expect(mocks.enqueue).not.toHaveBeenCalled();
  } finally {
    env.BLENDER_PATH = originalBlender;
  }
});

it('pins the connected room floor in a Cycles proof and its final render', async () => {
  vi.clearAllMocks();
  const originalUploadDir = env.UPLOAD_DIR;
  const originalBlender = env.BLENDER_PATH;
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'lamna-passage-proof-'));
  env.UPLOAD_DIR = uploadDir;
  env.BLENDER_PATH = 'mocked-blender-worker';
  try {
    const room = (id: string, floor: string, points: Array<[number, number]>) => ({
      id, name: id, modules: [], floorFinishId: floor, floorFinishName: 'Woodgrain',
      walls: points.map(([x, y], index) => {
        const [ex, ey] = points[(index + 1) % points.length]!;
        return { id: id + index, start: { x, y }, end: { x: ex, y: ey }, height: 2700, thickness: 120 };
      }),
    });
    const kitchen = { ...room(roomId, 'lp-442', [[0, 0], [3000, 0], [3000, 2500], [0, 2500]]),
      doors: [{ id: 'shared-door', wallId: roomId + '0', position: 600, width: 900, height: 2100, renderPassage: true }] };
    const hall = { ...room('hall', 'lp-443', [[-1000, -2000], [3500, -2000], [3500, 0], [-1000, 0]]),
      wallTreatments: [{ wallId: 'hall2', insideLaminate: {
        id: 592, name: 'Levin 1538 SF', sampleWidthMm: 1220, sampleHeightMm: 2440,
      } }] };
    mocks.findDesign.mockResolvedValue({ id: designId, projectId: 'local', project: { lamnaPlusProjectId: '124' },
      currentVersionId: versionId, currentVersion: { revision: 1 } });
    mocks.findVersion.mockResolvedValue({ state: JSON.stringify({ rooms: [kitchen, hall] }) });
    mocks.findMaterials.mockResolvedValue([]);
    mocks.listLpMaterials.mockResolvedValue([
      { id: 442, name: 'Woodgrain', laminateMasterId: 150 },
      { id: 443, name: 'Woodgrain', laminateMasterId: 471 },
    ]);
    mocks.readSwatch.mockImplementation(async (_token: string, id: number) => ({
      bytes: normalMap(id === 150 ? 95 : id === 471 ? 203 : 52), type: 'image/png',
    }));
    const measuredPhoto = textureId(normalMap(52));
    await registerCataloguePhotoSpan(orgId, measuredPhoto, [1219.2, 2438.4]);
    const proof = await request(app).post('/api/v1/render').send({
      designId, roomId, camera, kind: 'still_hd', engine: 'cycles-cpu', lighting: { cyclesProof: true },
    });
    expect(proof.status).toBe(202);
    const pins = {
      connectedPassageVersion: 2, floorLaminateMasterId: 150, connectedFloorFinishes: { hall: { id: 471 } },
      catalogueSwatches: { 150: textureId(normalMap(95)), 471: textureId(normalMap(203)), 592: textureId(normalMap(52)) },
      cataloguePhotoSpans: { [measuredPhoto]: [1219.2, 2438.4] },
    };
    expect(proof.body.payload).toMatchObject(pins);
    await registerCataloguePhotoSpan(orgId, measuredPhoto, [1250, 2500]);
    mocks.findProof.mockResolvedValue({ kind: 'still_hd', payload: proof.body.payload, outputUrl: '/uploads/proof.png' });
    const final = await promote(proof.body.id, true);
    expect(final.status).toBe(202);
    expect(final.body.payload).toMatchObject(pins);
    expect(mocks.readSwatch).toHaveBeenCalledTimes(3);
    mocks.findProof.mockResolvedValueOnce({ id: 'failed-proof', designId, status: 'failed', payload: proof.body.payload })
      .mockResolvedValueOnce(null);
    const retry = await request(app).post('/api/v1/render/failed-proof/retry');
    expect(retry.status).toBe(202);
    expect(retry.body.payload).toMatchObject(pins);
    expect(mocks.readSwatch).toHaveBeenCalledTimes(3);
    const eevee = await request(app).post('/api/v1/render').send({
      designId, sourceStillId: proof.body.id, kind: 'still_hd', engine: 'eevee', useSourceRevision: true,
    });
    expect(eevee.status).toBe(409);

    const pinnedPhoto = renderSwatchPath(pins.catalogueSwatches[150]);
    const callsBeforeLoss = mocks.enqueue.mock.calls.length;
    await writeFile(pinnedPhoto, normalMap(203));
    const replaced = await promote(proof.body.id);
    expect(replaced.status).toBe(409);
    expect(replaced.body.error.message).toContain('frozen catalogue photo has changed');

    await rm(pinnedPhoto);
    const missing = await promote(proof.body.id);
    expect(missing.status).toBe(409);
    expect(missing.body.error.message).toContain('frozen catalogue photo cannot be read');
    expect(mocks.enqueue).toHaveBeenCalledTimes(callsBeforeLoss);
    expect(mocks.readSwatch).toHaveBeenCalledTimes(3);

    mocks.findQueuedJob.mockResolvedValue({ payload: final.body.payload });
    await expect(renderWithBlender({ jobId: 'mock-final', designId, designVersionId: versionId,
      roomId, kind: 'still_hd', engine: 'cycles-cpu' })).rejects.toThrow('frozen catalogue photo cannot be read');

    const unavailableSwatches = [{ id: 150, name: 'Woodgrain' }];
    mocks.findProof.mockResolvedValue({
      kind: 'still_hd', outputUrl: '/uploads/proof.png',
      payload: { ...proof.body.payload, catalogueSwatches: { 471: pins.catalogueSwatches[471], 592: pins.catalogueSwatches[592] },
        unavailableSwatches },
    });
    const approvedFallback = await promote(proof.body.id);
    expect(approvedFallback.status).toBe(202);
    expect(approvedFallback.body.payload.unavailableSwatches).toEqual(unavailableSwatches);
  } finally {
    env.UPLOAD_DIR = originalUploadDir;
    env.BLENDER_PATH = originalBlender;
    await rm(uploadDir, { recursive: true, force: true });
  }
});

it('pins the selected floor swatch and catalogue optics when promoting the proof', async () => {
  vi.clearAllMocks();
  const originalUploadDir = env.UPLOAD_DIR;
  const originalBlender = env.BLENDER_PATH;
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'lamna-linked-floor-proof-'));
  env.UPLOAD_DIR = uploadDir;
  env.BLENDER_PATH = 'mocked-blender-worker';
  try {
    const corners = [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2500 }, { x: 0, y: 2500 }];
    const state = JSON.stringify({ rooms: [{
      id: roomId, modules: [], floorFinishId: 'lp-442', floorFinishName: 'Woodgrain',
      walls: corners.map((start, i) => ({
        id: 'wall-' + i, start, end: corners[(i + 1) % corners.length], height: 2700, thickness: 120,
      })),
    }] });
    mocks.findDesign.mockResolvedValue({ id: designId, projectId: 'local', project: { lamnaPlusProjectId: '124' },
      currentVersionId: versionId, currentVersion: { revision: 1 } });
    mocks.findVersion.mockResolvedValue({ state });
    mocks.findMaterials.mockResolvedValue([]);
    mocks.listLpMaterials.mockResolvedValue([
      { id: 443, name: 'Woodgrain', laminateMasterId: 471 },
      { id: 442, name: 'Woodgrain', finishName: 'Fine Touch 701 HGL', laminateMasterId: 150 },
    ]);
    const bytes = normalMap(95);
    mocks.readSwatch.mockResolvedValue({ bytes, type: 'image/png' });
    const proof = await request(app).post('/api/v1/render').send({
      designId, roomId, camera, kind: 'still_hd', engine: 'cycles-cpu', lighting: { cyclesProof: true },
    });
    expect(proof.status).toBe(202);
    expect(proof.body.payload.doorPresentationVersion).toBe(1);
    expect(proof.body.payload.skirtingFinishVersion).toBe(1);
    expect(proof.body.payload.ceilingGridVersion).toBe(2);
    expect(proof.body.payload.frostedSkyVersion).toBe(1);
    expect(mocks.listLpMaterials).toHaveBeenCalledWith('fixture-token', 124);
    expect(mocks.readSwatch).toHaveBeenCalledTimes(1);
    expect(mocks.readSwatch).toHaveBeenCalledWith('fixture-token', 150, 'render');
    const pinnedFloor = {
      floorLaminateMasterId: 150, catalogueSwatches: { 150: textureId(bytes) },
      floorLaminateAppearance: { roughness: .14, clearcoat: 1 },
    };
    expect(proof.body.payload).toMatchObject(pinnedFloor);

    mocks.listLpMaterials.mockResolvedValue([{ id: 442, name: 'Woodgrain', laminateMasterId: 471 }]);
    mocks.findProof.mockResolvedValue({ kind: 'still_hd', payload: proof.body.payload, outputUrl: '/uploads/proof.png' });
    const final = await promote(proof.body.id);
    expect(final.status).toBe(202);
    expect(final.body.payload.doorPresentationVersion).toBe(1);
    expect(final.body.payload.skirtingFinishVersion).toBe(1);
    expect(final.body.payload.ceilingGridVersion).toBe(2);
    expect(final.body.payload.frostedSkyVersion).toBe(1);
    expect(mocks.listLpMaterials).toHaveBeenCalledTimes(1);
    expect(mocks.readSwatch).toHaveBeenCalledTimes(1);
    expect(final.body.payload).toMatchObject(pinnedFloor);
    const room = projectStateToScene(state).rooms[0]!;
    applyPinnedFloorFinish(room, renderSwatchPath(final.body.payload.catalogueSwatches['150']),
      undefined, final.body.payload.floorLaminateAppearance);
    expect(await readFile(room.floorFinish!.albedo!)).toEqual(bytes);
    expect(room.floorFinish).toMatchObject({ roughness: .14, clearcoat: 1 });
  } finally {
    env.UPLOAD_DIR = originalUploadDir;
    env.BLENDER_PATH = originalBlender;
    await rm(uploadDir, { recursive: true, force: true });
  }
});

it.each(['assigned-surfaces-v1', 'assigned-surfaces-v2'])('legacy promotion refreshes maps and preserves pinned %s proofs', async (coverage) => {
  vi.clearAllMocks();
  const previousUploadDir = env.UPLOAD_DIR;
  const previousBlenderPath = env.BLENDER_PATH;
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'lamna-legacy-proof-upload-'));
  env.UPLOAD_DIR = uploadDir;
  env.BLENDER_PATH = 'mocked-blender-worker';
  try {
    mocks.findDesign.mockResolvedValue({ id: designId, currentVersionId: 'later-version', currentVersion: { revision: 2 } });
    mocks.findVersion.mockImplementation(async ({ where }) =>
      where.id === versionId && where.designId === designId ? { state: pinnedState } : null);
    mocks.findMaterials.mockResolvedValue([{ id: materialId, name: materialName }]);

    const original = normalMap(128);
    const replacement = normalMap(180);
    expect(validCabinetSurfaceMap(original, 'normal')).toBe(true);
    expect(validCabinetSurfaceMap(replacement, 'normal')).toBe(true);
    await saveCabinetSurfaceMap(orgId, materialId, 'normal', original);
    const sourceScene = projectStateToScene(pinnedState);
    const originalSnapshot = await snapshotCabinetMaps(orgId, sourceScene.rooms[0]!.modules);
    expect(originalSnapshot).toEqual({ [materialName]: { normal: textureId(original) } });
    const worktopSnapshot = { 'proof-worktop': { albedo: textureId(replacement), normal: textureId(original) } };
    const laminateSnapshot = { 3: { normal: textureId(original) } };

    const source = {
      kind: 'still_hd',
      outputUrl: '/uploads/renders/fixture-proof.png',
      payload: {
        kind: 'still_hd', engine: 'cycles-cpu', designVersionId: versionId, designRevision: 1,
        roomId, camera, stillFormat: 'portrait', stillFocus: { apertureFStop: 4, distanceM: 1.2 },
        lighting: { cyclesProof: true },
      },
    };
    const measuredLight = { hdriStrength: 11.754304, fixtureOutputPercent: 48 };
    mocks.findProof.mockImplementation(async ({ where }) => {
      if (where.id === 'legacy-proof') return source;
      if (where.id === 'pinned-proof') {
        return { ...source, payload: { ...source.payload, cabinetMapSnapshot: originalSnapshot,
          doorPresentationVersion: 1,
          ceilingGridVersion: 1,
          worktopMapSnapshot: worktopSnapshot,
          laminateMapSnapshot: laminateSnapshot, laminateMapCoverage: coverage,
          lighting: { cyclesProof: true, balanceDaylight: true, physicalWindowLight: true },
          resolvedDaylightBalance: measuredLight } };
      }
      return null;
    });
    await saveCabinetSurfaceMap(orgId, materialId, 'normal', replacement);
    mocks.findMaterials.mockClear();

    const legacy = await promote('legacy-proof').expect(202);
    const pinned = await promote('pinned-proof').expect(202);
    expect(legacy.body.payload).toMatchObject({
      sourceStillId: 'legacy-proof',
      cabinetMapSnapshot: { [`name:${materialName}`]: { normal: textureId(replacement) } },
      cabinetMapIdentityVersion: 1,
      cabinetMapsRefreshed: true,
    });
    expect(pinned.body.payload).toMatchObject({
      sourceStillId: 'pinned-proof', cabinetMapSnapshot: originalSnapshot,
      doorPresentationVersion: 1,
      ceilingGridVersion: 1,
      worktopMapSnapshot: worktopSnapshot,
      laminateMapSnapshot: laminateSnapshot, laminateMapCoverage: coverage,
      lighting: { ...measuredLight, cyclesDetail: true, physicalWindowLight: true },
    });
    expect(pinned.body.payload.lighting).not.toHaveProperty('balanceDaylight');
    expect(pinned.body.payload).not.toHaveProperty('cabinetMapsRefreshed');
    expect(legacy.body.payload).not.toHaveProperty('laminateMapCoverage');
    expect(legacy.body.payload).not.toHaveProperty('doorPresentationVersion');
    expect(legacy.body.payload).not.toHaveProperty('skirtingFinishVersion');
    expect(legacy.body.payload).not.toHaveProperty('ceilingGridVersion');
    expect(legacy.body.payload).not.toHaveProperty('frostedSkyVersion');
    expect(source.payload).not.toHaveProperty('cabinetMapSnapshot');
    expect(mocks.findMaterials).toHaveBeenCalledTimes(1);

    for (const [result, expectedBytes] of [[legacy, replacement], [pinned, original]] as const) {
      expect(result.body.payload).toMatchObject({
        designVersionId: versionId, designRevision: 1, roomId, camera,
        stillFormat: source.payload.stillFormat, stillFocus: source.payload.stillFocus,
        lighting: { cyclesDetail: true },
      });
      const savedFronts = result.body.payload.doorPresentationVersion === 1;
      const scene = projectStateToScene(pinnedState, undefined, false, savedFronts);
      applyPinnedCabinetMaps(scene, result.body.payload.cabinetMapSnapshot, result.body.payload.cabinetMapIdentityVersion);
      const front = scene.rooms[0]!.modules.find(part => part.cabinetFront && part.materialName === materialName);
      expect(front?.cabinetNormal).toBeTruthy();
      expect(Boolean(front?.shutterRoutes?.length)).toBe(savedFronts);
      expect(await readFile(front!.cabinetNormal!)).toEqual(expectedBytes);
    }
    expect(mocks.enqueue).toHaveBeenCalledTimes(2);
  } finally {
    env.UPLOAD_DIR = previousUploadDir;
    env.BLENDER_PATH = previousBlenderPath;
    await rm(uploadDir, { recursive: true, force: true });
  }
});
