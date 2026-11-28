/**
 * Interrupt a collab edit before the 250ms flush, then recover it from the client doc.
 * The parent sets DATABASE_URL to review4_crash_test. This process never binds port 3000.
 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { createApp } from '../src/app.js';
import { attachPresence } from '../src/realtime/presence.js';
import { prisma } from '../src/db.js';
import { env } from '../src/config/env.js';

const app = createApp();
const orgId = 'replay-crash-org';
const phase = process.env.CRASH_PHASE ?? '';
const updateFile = process.env.CRASH_UPDATE_FILE ?? '';

function sign(id: string) {
  return jwt.sign(
    { userId: id, email: id + '@lamna.test', roles: ['designer'], orgId },
    env.JWT_SECRET,
    { algorithm: env.JWT_ALGORITHM, expiresIn: '1h' },
  );
}

function connect(port: number, designId: string, token: string): Promise<{ ws: WebSocket; hello: { yjsState?: string } }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/design/${designId}?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('collab hello timed out'));
    }, 8_000);
    ws.on('error', (err) => { clearTimeout(timer); reject(err); });
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type?: string; yjsState?: string };
      if (msg.type !== 'hello') return;
      clearTimeout(timer);
      resolve({ ws, hello: msg });
    });
  });
}

async function listen(): Promise<{ port: number; close: () => Promise<void> }> {
  const server = createServer(app);
  attachPresence(server);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', () => resolve()); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  return {
    port: address.port,
    close: () => new Promise((resolve, reject) => { server.close((err) => (err ? reject(err) : resolve())); }),
  };
}

async function roomName(designId: string, token: string): Promise<string> {
  const res = await request(app).get(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${token}`);
  if (res.status !== 200) throw new Error('read ' + res.status);
  return res.body.state.rooms[0].name as string;
}

async function interrupt() {
  const designerA = sign('crash-designer-a');
  const created = await request(app).post('/api/v1/designs').set('Authorization', `Bearer ${designerA}`).send({
    name: 'Crash replay',
    state: { designName: 'Crash replay', rooms: [{ id: 'room-1', name: 'Original', walls: [], modules: [] }] },
  });
  if (created.status !== 201) throw new Error('create ' + created.status);
  const designId = created.body.id as string;
  const live = await listen();
  const first = await connect(live.port, designId, designerA);
  const second = await connect(live.port, designId, sign('crash-designer-b'));
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(first.hello.yjsState ?? '', 'base64'), 'remote');
  const map = doc.getMap<string>('rooms');
  const raw = map.get('room-1');
  if (!raw) throw new Error('room missing');
  const room = JSON.parse(raw) as { name?: string };
  room.name = 'Interrupted';
  map.set('room-1', JSON.stringify(room));
  const update = Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
  writeFileSync(updateFile, JSON.stringify({ designId, update }));
  first.ws.send(JSON.stringify({ type: 'yjs-update', update }));
  await new Promise((resolve) => setTimeout(resolve, 40));
  console.log('CRASH_RESULT ' + JSON.stringify({
    phase: 'interrupt', designId, sent: true, secondPeer: second.ws.readyState === WebSocket.OPEN,
  }));
  process.exit(0);
}

async function recover() {
  const saved = JSON.parse(readFileSync(updateFile, 'utf8')) as { designId: string; update: string };
  const designerA = sign('crash-designer-a');
  const before = await roomName(saved.designId, designerA);
  const live = await listen();
  const first = await connect(live.port, saved.designId, designerA);
  const second = await connect(live.port, saved.designId, sign('crash-designer-b'));
  first.ws.send(JSON.stringify({ type: 'yjs-update', update: saved.update }));
  const deadline = Date.now() + 4_000;
  let landed = before;
  while (Date.now() < deadline) {
    landed = await roomName(saved.designId, designerA);
    if (landed === 'Interrupted') break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const third = await connect(live.port, saved.designId, sign('crash-designer-c'));
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(third.hello.yjsState ?? '', 'base64'));
  const raw = doc.getMap<string>('rooms').get('room-1');
  const thirdName = raw ? (JSON.parse(raw) as { name?: string }).name : null;
  third.ws.close();
  second.ws.close();
  first.ws.close();
  await live.close();
  console.log('CRASH_RESULT ' + JSON.stringify({
    phase: 'recover',
    before,
    landed,
    thirdName,
    peersReconnected: 2,
  }));
}

const run = phase === 'interrupt' ? interrupt : recover;
run()
  .catch((err: unknown) => {
    console.log('CRASH_RESULT ' + JSON.stringify({ ok: false, error: err instanceof Error ? err.message.slice(0, 800) : 'failed' }));
    process.exitCode = 1;
  })
  .finally(async () => {
    if (phase !== 'interrupt') await prisma.$disconnect();
  });
