/**
 * One bounded worker still pair, then one purchased debit for two concurrent retries.
 * The parent sets DATABASE_URL to review4_render_test and REDIS_URL to a non-default Redis database.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { env } from '../src/config/env.js';
import { enqueueRender } from '../src/services/render-queue.service.js';

const app = createApp();
const orgId = 'replay-render-org';
const uploadDir = path.resolve('qa/reports/exploratory/review4-worker');

function sign() {
  return jwt.sign(
    { userId: 'render-designer', email: 'render-designer@lamna.test', roles: ['designer'], orgId },
    env.JWT_SECRET,
    { algorithm: env.JWT_ALGORITHM, expiresIn: '1h' },
  );
}

const wide = { pos: [1.6, 2.2, 1.45] as [number, number, number], target: [2.3, 0.75, 0.85] as [number, number, number], fovDeg: 55 };
const eye = { pos: [1.5, 2.4, 1.5] as [number, number, number], target: [2.2, 0.9, 0.9] as [number, number, number], fovDeg: 50 };

async function waitDone(ids: string[]) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const rows = await prisma.renderJob.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, error: true, outputUrl: true, payload: true } });
    if (rows.length === ids.length && rows.every((row) => row.status === 'done' || row.status === 'failed')) return rows;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('worker stills did not finish');
}

async function main() {
  if (!env.DATABASE_URL.includes('review4_render_test')) throw new Error('refusing unexpected database');
  if (!env.REDIS_URL?.endsWith('/1') && !env.REDIS_URL?.endsWith('/2')) throw new Error('refusing the default Redis database');
  mkdirSync(uploadDir, { recursive: true });
  await prisma.org.create({ data: { id: orgId, name: 'Render replay' } });
  await prisma.user.create({ data: { id: 'render-designer', orgId, roles: 'designer', email: 'render-designer@lamna.test' } });
  await prisma.renderCredits.create({ data: { orgId, balance: 10 } });
  const design = await prisma.design.create({ data: { orgId, name: 'Render room' } });
  const version = await prisma.designVersion.create({
    data: {
      designId: design.id,
      revision: 1,
      authorId: 'render-designer',
      state: JSON.stringify({
        designName: 'Render room',
        rooms: [{
          id: 'room-1', height: 2700,
          walls: [
            { id: 'w1', start: { x: 0, y: 0 }, end: { x: 5400, y: 0 }, height: 2700, thickness: 150 },
            { id: 'w2', start: { x: 5400, y: 0 }, end: { x: 5400, y: 4000 }, height: 2700, thickness: 150 },
            { id: 'w3', start: { x: 5400, y: 4000 }, end: { x: 0, y: 4000 }, height: 2700, thickness: 150 },
            { id: 'w4', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 150 },
          ],
          modules: [
            { id: 'linen', type: 'base', x: 1800, y: 200, width: 900, height: 720, depth: 560, thick: 18, material: 'White', color: '#f5f0e6' },
            { id: 'mark', type: 'base', x: 3000, y: 1400, width: 220, height: 2200, depth: 220, thick: 18, material: 'Blue', color: '#1d4ed8' },
          ],
        }],
      }),
    },
  });
  await prisma.design.update({ where: { id: design.id }, data: { currentVersionId: version.id } });

  const worker = spawn(process.execPath, ['--import', 'tsx', 'src/worker/render-worker.ts'], {
    cwd: path.resolve('server'),
    env: { ...process.env, LOG_LEVEL: 'info' },
    windowsHide: true,
  });
  let workerLog = '';
  worker.stdout?.on('data', (chunk) => { workerLog = (workerLog + chunk).slice(-2000); });
  worker.stderr?.on('data', (chunk) => { workerLog = (workerLog + chunk).slice(-2000); });
  const ready = Date.now() + 30_000;
  while (!workerLog.includes('ready') && Date.now() < ready) {
    if (worker.exitCode != null) throw new Error('worker exited before ready');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!workerLog.includes('ready')) throw new Error('worker did not become ready');

  const jobs = [];
  for (const [name, camera] of [['wide', wide], ['eye', eye]] as const) {
    const job = await prisma.renderJob.create({
      data: {
        orgId, designId: design.id, kind: 'still_fhd', status: 'queued', creditCost: 0, createdByUserId: 'render-designer',
        payload: { kind: 'still_fhd', engine: 'eevee', designVersionId: version.id, camera, roomId: 'room-1' },
      },
    });
    await enqueueRender({ jobId: job.id, kind: 'still_fhd', designId: design.id, designVersionId: version.id, engine: 'eevee', camera, roomId: 'room-1' });
    jobs.push({ name, id: job.id });
  }
  const done = await waitDone(jobs.map((job) => job.id));
  const stills = jobs.map((job) => {
    const row = done.find((item) => item.id === job.id);
    const payload = row?.payload && typeof row.payload === 'object' ? row.payload as { workerBuildId?: string } : {};
    let bytes = 0;
    const file = path.join(path.resolve(env.UPLOAD_DIR), 'renders', job.id + '.png');
    try { bytes = statSync(file).size; } catch { bytes = 0; }
    return { name: job.name, status: row?.status, workerBuildId: payload.workerBuildId ?? null, bytes, error: row?.error ?? null };
  });

  const failed = await prisma.renderJob.create({
    data: {
      orgId, designId: design.id, kind: 'still_fhd', status: 'failed', creditCost: 1, createdByUserId: 'render-designer',
      payload: { kind: 'still_fhd', engine: 'eevee', designVersionId: version.id, roomId: 'room-1', camera: eye },
      error: 'replay failure',
    },
  });
  const auth = sign();
  const [first, second] = await Promise.all([
    request(app).post(`/api/v1/render/${failed.id}/retry`).set('Authorization', `Bearer ${auth}`),
    request(app).post(`/api/v1/render/${failed.id}/retry`).set('Authorization', `Bearer ${auth}`),
  ]);
  const replacements = await prisma.renderJob.findMany({ where: { designId: design.id, id: { notIn: [...jobs.map((job) => job.id), failed.id] } } });
  const credits = await prisma.renderCredits.findUnique({ where: { orgId } });
  worker.kill();
  console.log('RENDER_RESULT ' + JSON.stringify({
    stills,
    retryStatus: [first.status, second.status].sort(),
    replacements: replacements.length,
    balance: credits?.balance ?? null,
  }));
  process.exit(0);
}

main()
  .catch((err: unknown) => {
    console.log('RENDER_RESULT ' + JSON.stringify({ ok: false, error: err instanceof Error ? err.message.slice(0, 800) : 'failed' }));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
