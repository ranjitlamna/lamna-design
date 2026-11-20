import jwt from 'jsonwebtoken';
import { prisma } from '../src/db.js';
import { env } from '../src/config/env.js';

const user = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
if (!user) throw new Error('no user');
const roles = user.roles
  .split(',')
  .map((r) => r.trim())
  .filter(Boolean);
const token = jwt.sign(
  {
    userId: user.id,
    orgId: user.orgId,
    ...(user.email ? { email: user.email } : {}),
    roles: roles.length ? roles : ['admin'],
  },
  env.JWT_SECRET,
  { algorithm: env.JWT_ALGORITHM, expiresIn: '10m' }
);

const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
};

const state = {
  designName: 'Workflow lock probe',
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, height: 2700, thickness: 150 }],
      modules: [],
    },
  ],
};

async function call(method: string, path: string, body?: unknown, extra?: Record<string, string>) {
  const res = await fetch(`http://127.0.0.1:3000/api/v1${path}`, {
    method,
    headers: { ...headers, ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text.slice(0, 300);
  }
  return { status: res.status, json };
}

const created = await call('POST', '/designs', { name: 'Workflow lock probe', state });
const id = (created.json as { id?: string })?.id;
console.log('create', created.status, id ?? created.json);
if (!id) process.exit(1);

try {
  const locked = await call('POST', `/designs/${id}/workflow-lock`, { reason: 'review' });
  const lockBody = locked.json as { workflowLock?: string; lockedByUserId?: string | null; error?: { code?: string } };
  console.log('lock', locked.status, lockBody.workflowLock ?? lockBody.error?.code, 'edit', lockBody.lockedByUserId ?? null);

  const put = await call(
    'PUT',
    `/designs/${id}`,
    { state: { ...state, designName: 'Changed' } },
    { 'If-Match': 'W/"1"' }
  );
  const putErr = (put.json as { error?: { code?: string } })?.error?.code;
  console.log('put', put.status, putErr ?? 'ok');

  const stage = await call('PATCH', `/designs/${id}/pipeline-stage`, { pipelineStage: 'review' });
  console.log('stage', stage.status, (stage.json as { pipelineStage?: string; currentRevision?: number }).pipelineStage, (stage.json as { currentRevision?: number }).currentRevision);

  const cleared = await call('DELETE', `/designs/${id}/workflow-lock`);
  console.log('unlock', cleared.status, (cleared.json as { workflowLock?: string | null }).workflowLock);
} finally {
  const removed = await call('DELETE', `/designs/${id}`);
  console.log('delete', removed.status);
  await prisma.$disconnect();
}
