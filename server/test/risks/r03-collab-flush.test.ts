/**
 * R-03 — a Yjs room-name edit must land in the JSON DesignVersion without a
 * REST PUT. Last peer leave flushes immediately. A peer that stays connected
 * lands on the 250ms debounce. This does not kill a process.
 */
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { createApp } from '../../src/app.js';
import { attachPresence } from '../../src/realtime/presence.js';
import { ensureUser, type TestUser } from '../helpers.js';
import { kitchenState, waitFor } from './helpers.js';

const app = createApp();
let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer(app);
  attachPresence(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('test server has no port');
  port = addr.port;
});

afterAll(async () => {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

async function createDesign(user: TestUser, roomName: string): Promise<string> {
  const state = kitchenState([], 'R-03');
  state.rooms[0]!.name = roomName;
  const created = await request(app)
    .post('/api/v1/designs')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ name: 'R-03 flush', state });
  expect(created.status).toBe(201);
  return created.body.id as string;
}

async function roomName(user: TestUser, designId: string): Promise<string> {
  const res = await request(app)
    .get(`/api/v1/designs/${designId}`)
    .set('Authorization', `Bearer ${user.token}`);
  expect(res.status).toBe(200);
  return res.body.state.rooms[0].name as string;
}

function connect(designId: string, token: string): Promise<{ ws: WebSocket; hello: { yjsState?: string } }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/design/${designId}?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('timed out waiting for collab hello'));
    }, 8_000);
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type?: string; yjsState?: string };
      if (msg.type !== 'hello') return;
      clearTimeout(timer);
      resolve({ ws, hello: msg });
    });
  });
}

function pushRoomName(ws: WebSocket, helloState: string | undefined, roomId: string, name: string) {
  if (!helloState) throw new Error('hello missing yjs state');
  const doc = new Y.Doc();
  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'remote' || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'yjs-update', update: Buffer.from(update).toString('base64') }));
  });
  Y.applyUpdate(doc, Buffer.from(helloState, 'base64'), 'remote');
  const map = doc.getMap<string>('rooms');
  const raw = map.get(roomId);
  if (!raw) throw new Error(`room ${roomId} missing from yjs hello`);
  const room = JSON.parse(raw) as { name?: string };
  room.name = name;
  map.set(roomId, JSON.stringify(room));
}

describe('R-03 collab snapshot flush', () => {
  it('writes the room name when the last peer leaves, before the debounce', async () => {
    const user = await ensureUser({ id: 'r03-leave', orgId: 'r03-org-leave', roles: ['admin'] });
    const designId = await createDesign(user, 'Room');
    const { ws, hello } = await connect(designId, user.token);
    pushRoomName(ws, hello.yjsState, 'room-1', 'KeptAfterLeave');
    const started = Date.now();
    ws.close();
    const landed = await waitFor(async () => (await roomName(user, designId)) === 'KeptAfterLeave', {
      timeoutMs: 4_000,
    });
    expect(landed).toBe(true);
    expect(Date.now() - started).toBeLessThan(4_000);

    const again = await connect(designId, user.token);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Buffer.from(again.hello.yjsState ?? '', 'base64'));
    const raw = doc.getMap<string>('rooms').get('room-1');
    expect(raw && (JSON.parse(raw) as { name?: string }).name).toBe('KeptAfterLeave');
    again.ws.close();
  });

  it('writes the room name on the debounce while a peer stays connected', async () => {
    const user = await ensureUser({ id: 'r03-debounce', orgId: 'r03-org-debounce', roles: ['admin'] });
    const designId = await createDesign(user, 'Room');
    const { ws, hello } = await connect(designId, user.token);
    pushRoomName(ws, hello.yjsState, 'room-1', 'KeptWhileConnected');
    await new Promise((r) => setTimeout(r, 40));
    expect(await roomName(user, designId)).toBe('Room');
    const started = Date.now();
    const landed = await waitFor(async () => (await roomName(user, designId)) === 'KeptWhileConnected', {
      timeoutMs: 3_000,
    });
    expect(landed).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(150);
    ws.close();
  }, 15_000);
});
