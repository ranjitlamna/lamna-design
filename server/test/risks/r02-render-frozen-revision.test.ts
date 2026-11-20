/**
 * R-02 — Queued renders do not freeze the design revision.
 *
 * Revision A is saved, a render is enqueued through the real route while the
 * render worker is blocked (`renderGate`), revision B is saved, then the
 * worker is released and the real processing path runs. The output must be
 * built from revision A.
 *
 * CPU path: the PNG on disk is compared byte-for-byte with the real
 * `renderScenePreviewPng(projectStateToScene(<stored revision state>))`.
 * Blender path: the real `renderWithBlender` is run with `BLENDER_PATH`
 * pointing at a missing binary; the scene JSON it hands to Blender is
 * captured from its `fs.writeFile` call.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const restoreEnv = vi.hoisted(() => {
  const overrides: Record<string, string> = {
    REDIS_URL: '',
    BLENDER_PATH: '',
    RENDER_FREE_CREDITS_PER_USER: '1000',
    RENDER_MAX_INFLIGHT: '0',
    RATE_LIMIT_MAX: '10000',
  };
  const saved = Object.fromEntries(Object.keys(overrides).map((k) => [k, process.env[k]]));
  Object.assign(process.env, overrides);
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
});

vi.mock('../../src/lib/blender-path.js', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/blender-path.js')>()),
  detectBlenderPath: () => null,
}));

vi.mock('../../src/services/render-queue.service.js', async (orig) => {
  const actual = await orig<typeof import('../../src/services/render-queue.service.js')>();
  const { renderGate } = await import('../fault/fake-render-worker.js');
  return { ...actual, enqueueRender: renderGate.wrap(actual.enqueueRender) };
});

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db.js';
import { renderScenePreviewPng } from '../../src/services/preview-renderer.js';
import {
  projectStateToScene,
  renderWithBlender,
  type BlenderScene,
} from '../../src/services/blender-renderer.js';
import { renderGate } from '../fault/fake-render-worker.js';
import { ensureUser, resetDatabase, type TestUser } from '../helpers.js';
import { kitchenState, makeUploadDirs, waitForRenderJob } from './helpers.js';

const app = createApp();
const dirs = makeUploadDirs('r02');
const STATE_A = kitchenState([600], 'Revision A');
const STATE_B = kitchenState([1800, 900, 450], 'Revision B');

let user: TestUser;

async function storedState(designId: string, revision: number): Promise<string> {
  const v = await prisma.designVersion.findUnique({
    where: { designId_revision: { designId, revision } },
  });
  expect(v).toBeTruthy();
  return v!.state;
}

/** Revision A saved → render enqueued with worker blocked → revision B saved. */
async function enqueueBetweenRevisions() {
  const created = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-02', state: STATE_A });
  expect(created.status).toBe(201);
  const designId = created.body.id as string;

  renderGate.blocked = true;
  const job = await request(app)
    .post('/api/v1/render')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ designId, kind: 'still_fhd' });
  expect(job.status).toBe(202);
  expect(renderGate.held).toHaveLength(1);

  const saved = await request(app)
    .put(`/api/v1/designs/${designId}`)
    .set('Authorization', `Bearer ${user.token}`)
    .send({ state: STATE_B });
  expect(saved.status).toBe(200);
  expect(saved.body.currentRevision).toBe(2);

  return { designId, jobId: job.body.id as string };
}

function moduleWidths(scene: Pick<BlenderScene, 'rooms'>): number[] {
  return scene.rooms.flatMap((r) => r.modules.map((m) => m.width));
}

beforeAll(() => {
  env.UPLOAD_DIR = dirs.good;
});

beforeEach(async () => {
  renderGate.reset();
  env.UPLOAD_DIR = dirs.good;
  env.BLENDER_PATH = '';
  await resetDatabase();
  user = await ensureUser({ id: 'r02-user', orgId: 'r02-org', roles: ['admin'] });
});

afterEach(() => {
  renderGate.reset();
  vi.restoreAllMocks();
});

afterAll(async () => {
  dirs.cleanup();
  restoreEnv();
  await prisma.$disconnect();
});

/** Captures the scene JSON `renderWithBlender` writes for Blender. */
function captureBlenderScenes(): BlenderScene[] {
  const scenes: BlenderScene[] = [];
  const realWrite = fsp.writeFile.bind(fsp);
  vi.spyOn(fsp, 'writeFile').mockImplementation(async (file, data, options) => {
    if (String(file).endsWith('.scene.json')) scenes.push(JSON.parse(String(data)) as BlenderScene);
    return realWrite(file, data, options);
  });
  env.BLENDER_PATH = path.join(dirs.root, 'missing-blender.exe');
  return scenes;
}

describe('R-02 harness preconditions', () => {
  it('revision A and revision B produce distinguishable preview images', async () => {
    const { designId } = await enqueueBetweenRevisions();
    const a = renderScenePreviewPng(projectStateToScene(await storedState(designId, 1)));
    const b = renderScenePreviewPng(projectStateToScene(await storedState(designId, 2)));
    expect(a.equals(b)).toBe(false);
  });

  it('CPU preview output is byte-identical to the expected render when no edit intervenes', async () => {
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'R-02 control', state: STATE_A });
    renderGate.blocked = true;
    const job = await request(app)
      .post('/api/v1/render')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ designId: created.body.id, kind: 'still_fhd' });
    expect(job.status).toBe(202);
    await renderGate.release();
    expect((await waitForRenderJob(job.body.id))?.status).toBe('done');
    const png = fs.readFileSync(path.join(dirs.good, 'renders', `${job.body.id}.png`));
    const expected = renderScenePreviewPng(projectStateToScene(await storedState(created.body.id, 1)));
    expect(png.equals(expected)).toBe(true);
  });

  it('Blender scene capture sees the design the job points at', async () => {
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'R-02 blender control', state: STATE_A });
    const version = await prisma.designVersion.findFirst({
      where: { designId: created.body.id, revision: 1 },
      select: { id: true },
    });
    expect(version?.id).toBeTruthy();
    const scenes = captureBlenderScenes();
    await expect(
      renderWithBlender({
        jobId: 'r02-control',
        designId: created.body.id,
        designVersionId: version!.id,
        kind: 'still_fhd',
      })
    ).rejects.toThrow(/Blender exited/);
    expect(scenes).toHaveLength(1);
    const expected = projectStateToScene(await storedState(created.body.id, 1));
    expect(moduleWidths(scenes[0]!)).toEqual(moduleWidths(expected));
    expect(moduleWidths(expected)).not.toEqual(moduleWidths(projectStateToScene(JSON.stringify(STATE_B))));
  });
});

describe('R-02 queued render uses the revision it was submitted against', () => {
  // The job stores designVersionId at enqueue. The worker must not load a later save.
  it('CPU preview: job queued at revision A renders revision A after B is saved', async () => {
    const { designId, jobId } = await enqueueBetweenRevisions();
    await renderGate.release();
    const job = await waitForRenderJob(jobId);
    expect(job?.status).toBe('done');
    const png = fs.readFileSync(path.join(dirs.good, 'renders', `${jobId}.png`));
    const expectedA = renderScenePreviewPng(projectStateToScene(await storedState(designId, 1)));
    expect(png.equals(expectedA)).toBe(true);
  });

  // Retry keeps the failed job's designVersionId. A missing id is rejected, not replaced with latest.
  it('retry of a failed job renders the original revision, not the latest edit', async () => {
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'R-02 retry', state: STATE_A });
    const designId = created.body.id as string;

    env.UPLOAD_DIR = dirs.broken;
    const first = await request(app)
      .post('/api/v1/render')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ designId, kind: 'still_fhd' });
    expect(first.status).toBe(202);
    expect((await waitForRenderJob(first.body.id))?.status).toBe('failed');
    env.UPLOAD_DIR = dirs.good;

    await request(app)
      .put(`/api/v1/designs/${designId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ state: STATE_B })
      .expect(200);

    const retry = await request(app)
      .post(`/api/v1/render/${first.body.id}/retry`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(retry.status).toBe(202);
    expect((await waitForRenderJob(retry.body.id))?.status).toBe('done');
    const png = fs.readFileSync(path.join(dirs.good, 'renders', `${retry.body.id}.png`));
    const expectedA = renderScenePreviewPng(projectStateToScene(await storedState(designId, 1)));
    expect(png.equals(expectedA)).toBe(true);
  });

  // Blender receives the version id captured when the job was queued.
  it('Blender path: scene handed to Blender is revision A', async () => {
    const { designId, jobId } = await enqueueBetweenRevisions();
    const held = renderGate.drop();
    expect(held).toHaveLength(1);
    const scenes = captureBlenderScenes();

    await expect(renderWithBlender({ ...held[0]!, jobId })).rejects.toThrow(/Blender exited/);
    expect(scenes).toHaveLength(1);
    const expectedA = projectStateToScene(await storedState(designId, 1));
    expect(moduleWidths(scenes[0]!)).toEqual(moduleWidths(expectedA));
  });
});
