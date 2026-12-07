import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { PNG } from 'pngjs';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { env } from '../../config/env.js';
import { laminateSurfaceMapKey, saveCabinetSurfaceMap } from '../../lib/cabinetSurfaceMap.js';
import { errorHandler } from '../../middleware/error-handler.js';
import render from './render.js';
import { registerCataloguePhotoSpan } from '../../services/catalogue-photo-span.js';
import { applyPinnedFloorFinish, applyPinnedLaminateMaps, projectStateToScene } from '../../services/blender-renderer.js';
import { renderSwatchPath, renderTextureId } from '../../services/render-catalogue-swatches.js';

const mock = vi.hoisted(() => ({ version: vi.fn(), source: vi.fn(), swatch: vi.fn(), enqueue: vi.fn() }));
vi.mock('../../db.js', () => {
  const prisma = {
    design: { findFirst: async () => ({ id: 'design', projectId: 'linked', project: { lamnaPlusProjectId: '124' },
      currentVersionId: 'revision', currentVersion: { revision: 1 } }) },
    designVersion: { findFirst: mock.version },
    material: { findMany: async () => [] },
    renderCredits: { findUnique: async () => ({ balance: 100 }), update: async () => ({}) },
    renderJob: { findFirst: mock.source, aggregate: async () => ({ _sum: { creditCost: 0 } }),
      create: async <T,>({ data }: { data: T }) => ({ ...data, id: 'submitted' }) },
    $executeRaw: async () => 0,
    $transaction: (run: (tx: unknown) => unknown) => run(prisma),
  };
  return { prisma };
});
vi.mock('../../services/render-queue.service.js', () => ({
  enqueueRender: mock.enqueue, assertOrgRenderCapacity: vi.fn(), reapStaleRenderJobs: vi.fn(),
}));
vi.mock('../../services/audit.service.js', () => ({ record: vi.fn() }));
vi.mock('../../services/lamnaplus-cutlist.service.js', async (original) => ({ ...await original(),
  listMaterialsForProject: async () => [{ id: 442, name: 'QA wood', laminateMasterId: 150 }],
  readLaminateSwatch: mock.swatch,
}));

function image(red: number, green: number, blue: number) {
  const png = new PNG({ width: 2, height: 2 });
  for (let i = 0; i < png.data.length; i += 4) png.data.set([red, green, blue, 255], i);
  return PNG.sync.write(png);
}

it.each(['linked-floor', 'wall-panel'] as const)('locks only the recovered photo maps on a %s', async surface => {
  vi.clearAllMocks();
  const orgId = 'photo-recovery-fixture';
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'lamna-photo-recovery-'));
  const oldUploadDir = env.UPLOAD_DIR;
  const oldBlender = env.BLENDER_PATH;
  env.UPLOAD_DIR = uploadDir;
  env.BLENDER_PATH = 'mocked-blender-worker';
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 'designer', orgId, roles: ['designer'], token: 'fixture-token' };
    next();
  });
  app.use('/render', render);
  app.use(errorHandler);
  const pts: [number, number][] = surface === 'linked-floor' ? [[0, 0], [3200, 0], [3200, 2500], [0, 2500]]
    : [[0, 0], [3100, 0], [3100, 2900], [900, 2900], [900, 3300], [0, 3300]];
  const laminate = (id: number) => ({ id, name: 'QA wood', sampleWidthMm: 1220, sampleHeightMm: 2440 });
  const state = JSON.stringify({ rooms: [{ id: 'room', modules: [],
    ...(surface === 'linked-floor' ? { floorFinishId: 'lp-442', floorFinishName: 'QA wood' } : {}),
    wallTreatments: [
      { wallId: 'wall2', insideLaminate: laminate(149) },
      ...(surface === 'wall-panel' ? [{ wallId: 'wall0', insideLaminate: laminate(150) }] : []),
    ],
    walls: pts.map(([x, y], i) => ({
      id: 'wall' + i, start: { x, y }, end: { x: pts[(i + 1) % pts.length]![0], y: pts[(i + 1) % pts.length]![1] },
      height: 2700, thickness: 120,
    })),
  }] });
  mock.version.mockResolvedValue({ state });
  const camera = { pos: [1, 2, 1.5], target: [1.5, 1, 1], fovDeg: 48 };
  const ordinary = { designId: 'design', roomId: 'room', camera, kind: 'still_hd', engine: 'cycles-cpu',
    lighting: { cyclesProof: true } };
  const replay = { ...ordinary, sourceStillId: 'prior', useSourceRevision: true };
  const recover = { ...replay, recoverMissingSwatches: true, recoverSwatchId: 150 };
  const source = (payload: unknown) => ({ kind: 'still_hd', outputUrl: '/uploads/fixture.png', payload });
  try {
    const colour = image(94, 60, 33), normal = image(160, 128, 248), roughness = image(97, 97, 97);
    const priorColour = image(110, 89, 63), priorRoughness = image(173, 173, 173), other = image(67, 67, 67);
    const photo = renderTextureId(colour, 'png'), priorPhoto = renderTextureId(priorColour, 'png');
    const key = laminateSurfaceMapKey(150, photo), priorKey = laminateSurfaceMapKey(149, priorPhoto);
    await saveCabinetSurfaceMap(orgId, key, 'normal', normal);
    await saveCabinetSurfaceMap(orgId, key, 'roughness', roughness);
    await saveCabinetSurfaceMap(orgId, priorKey, 'roughness', priorRoughness);
    await registerCataloguePhotoSpan(orgId, photo, [1220, 2440]);
    await registerCataloguePhotoSpan(orgId, priorPhoto, [1000, 2000]);

    mock.swatch.mockImplementation(async (_token, id) => {
      if (id !== 149) throw new Error('Temporarily unavailable');
      return { bytes: priorColour, type: 'image/png' };
    });
    const missing = await request(app).post('/render').send(ordinary);
    expect(missing.status, JSON.stringify(missing.body)).toBe(202);
    const historic = missing.body.payload;
    expect(historic.unavailableSwatches).toMatchObject([{ id: 150 }]);
    expect(historic.laminateMapSnapshot[149]).toEqual({ roughness: renderTextureId(priorRoughness, 'png') });
    if (surface === 'wall-panel') delete historic.laminateMapCoverage;

    mock.source.mockResolvedValueOnce(source(historic));
    const unavailable = await request(app).post('/render').send(recover);
    expect(unavailable.status).toBe(409);
    expect(mock.enqueue).toHaveBeenCalledTimes(1);

    mock.swatch.mockResolvedValue({ bytes: other, type: 'image/png' });
    mock.source.mockResolvedValueOnce(source(historic));
    const wrong = await request(app).post('/render').send(recover);
    expect(wrong.status).toBe(202);
    expect(wrong.body.payload.catalogueSwatches[150]).toBe(renderTextureId(other, 'png'));
    expect(wrong.body.payload.laminateMapSnapshot[150]).toBeUndefined();

    await saveCabinetSurfaceMap(orgId, priorKey, 'roughness', other);
    mock.swatch.mockClear();
    mock.swatch.mockResolvedValue({ bytes: colour, type: 'image/png' });
    mock.source.mockResolvedValueOnce(source(historic));
    const recovered = await request(app).post('/render').send(recover);
    expect(recovered.status, JSON.stringify(recovered.body)).toBe(202);
    expect(mock.swatch.mock.calls.map(([, id]) => id)).toEqual([150]);
    const pinned = recovered.body.payload;
    expect(pinned.catalogueSwatches).toEqual({ 149: priorPhoto, 150: photo });
    expect(pinned.cataloguePhotoSpans).toEqual({ [priorPhoto]: [1000, 2000], [photo]: [1220, 2440] });
    expect(pinned.laminateMapSnapshot[149]).toEqual(historic.laminateMapSnapshot[149]);
    expect(await readFile(renderSwatchPath(pinned.laminateMapSnapshot[149].roughness))).toEqual(priorRoughness);
    expect(pinned.laminateMapCoverage).toEqual(historic.laminateMapCoverage);
    expect(pinned.laminateMapRecoveredIds).toEqual(surface === 'wall-panel' ? [150] : undefined);
    for (const [kind, bytes] of Object.entries({ normal, roughness })) {
      expect(await readFile(renderSwatchPath(pinned.laminateMapSnapshot[150][kind]))).toEqual(bytes);
    }

    const scene = projectStateToScene(state);
    const room = scene.rooms[0]!;
    for (const wall of room.walls) for (const face of wall.finishes ?? []) {
      if (face.laminate) face.laminateAlbedo = renderSwatchPath(pinned.catalogueSwatches[face.laminate.id]);
    }
    applyPinnedLaminateMaps(scene, pinned.laminateMapSnapshot, pinned.laminateMapCoverage, pinned.laminateMapRecoveredIds);
    const recoveredMap = renderSwatchPath(pinned.laminateMapSnapshot[150].roughness);
    if (surface === 'linked-floor') {
      applyPinnedFloorFinish(room, renderSwatchPath(photo), pinned.laminateMapSnapshot[150]);
      expect(room.floorFinish?.roughnessMap).toBe(recoveredMap);
    } else {
      const assigned = room.walls.flatMap(wall => wall.finishes ?? []);
      expect(assigned.find(face => face.laminate?.id === 150)?.laminateRoughnessMap).toBe(recoveredMap);
      expect(assigned.find(face => face.laminate?.id === 149)?.laminateRoughnessMap).toBeUndefined();
    }

    await saveCabinetSurfaceMap(orgId, key, 'roughness', other);
    mock.swatch.mockClear();
    mock.source.mockResolvedValueOnce(source(pinned));
    const final = await request(app).post('/render').send({ ...replay, finalizeLightingProof: true });
    expect(final.status, JSON.stringify(final.body)).toBe(202);
    mock.source.mockResolvedValueOnce({ ...source(pinned), id: 'failed', designId: 'design', status: 'failed' })
      .mockResolvedValueOnce(null);
    const retry = await request(app).post('/render/failed/retry');
    expect(retry.status, JSON.stringify(retry.body)).toBe(202);
    expect(mock.swatch).not.toHaveBeenCalled();
    for (const result of [final.body.payload, retry.body.payload]) {
      for (const field of ['catalogueSwatches', 'cataloguePhotoSpans', 'laminateMapSnapshot', 'laminateMapCoverage',
        'laminateMapRecoveredIds', 'designVersionId', 'camera']) {
        expect(result[field], field).toEqual(pinned[field]);
      }
    }
  } finally {
    env.UPLOAD_DIR = oldUploadDir;
    env.BLENDER_PATH = oldBlender;
    await rm(uploadDir, { recursive: true, force: true });
  }
});
