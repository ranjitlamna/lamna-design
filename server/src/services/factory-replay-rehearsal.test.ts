import { createServer, type IncomingMessage } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { env } from '../config/env.js';
import { commitReservedOffcuts, createProjectLayoutRun, reserveNestOffcuts } from './lamnaplus-cutlist.service.js';

type Offcut = { id: string; status: 'available' | 'reserved' | 'used'; token?: string; runId?: number };
type Layout = { id: number; issueKey: string; contentHash: string };
type Order = { issueKey: string; runId: number; contentHash: string };
type Movement = { offcutId: string; issueKey: string; runId: number };
type Store = { offcuts: Offcut[]; layouts: Layout[]; orders: Order[]; movements: Movement[] };
type Receipt = { issueKey: string; receipt: 'accepted' | 'superseded'; contentHash: string };

const dirs: string[] = [];
const servers: Array<{ close: () => Promise<void> }> = [];
const previousUrl = env.LAMNAPLUS_API_URL;

afterEach(async () => {
  env.LAMNAPLUS_API_URL = previousUrl;
  for (const server of servers) await server.close();
  servers.length = 0;
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs.length = 0;
});

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function startStore(seed: string[], options: { dropFirstCommit?: boolean } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'lamna-replay-'));
  dirs.push(dir);
  const file = path.join(dir, 'store.json');
  const empty: Store = {
    offcuts: seed.map((id) => ({ id, status: 'available' })),
    layouts: [],
    orders: [],
    movements: [],
  };
  writeFileSync(file, JSON.stringify(empty));
  const droppedCommits = new Set<string>();
  let tail = Promise.resolve();
  const locked = <T>(fn: () => T): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };
  const load = () => JSON.parse(readFileSync(file, 'utf8')) as Store;
  const save = (store: Store) => writeFileSync(file, JSON.stringify(store));
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const body = req.method === 'GET' ? {} : await readBody(req);
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    await locked(() => {
      const store = load();
      if (req.method === 'POST' && url.pathname === '/api/cutlists/offcuts/reserve') {
        const ids = Array.isArray(body.offcutIds) ? body.offcutIds.map(String) : [];
        const token = String(body.reservationToken ?? '');
        const reserved: string[] = [];
        const unavailable: string[] = [];
        for (const id of ids) {
          const row = store.offcuts.find((item) => item.id === id);
          if (!row) {
            unavailable.push(id);
            continue;
          }
          if (row.token === token && (row.status === 'reserved' || row.status === 'used')) {
            reserved.push(id);
            continue;
          }
          if (row.status === 'available') {
            row.status = 'reserved';
            row.token = token;
            reserved.push(id);
          } else unavailable.push(id);
        }
        save(store);
        send(200, { reserved, unavailable });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/cutlists/offcuts/commit') {
        const ids = Array.isArray(body.offcutIds) ? body.offcutIds.map(String) : [];
        const token = String(body.reservationToken ?? '');
        const runId = Number(body.runId);
        const used: string[] = [];
        const mismatched: string[] = [];
        const pending: Offcut[] = [];
        const runIsUsable = Number.isInteger(runId) && runId > 0;
        for (const id of ids) {
          const row = store.offcuts.find((item) => item.id === id);
          if (!row || row.token !== token || !runIsUsable) {
            mismatched.push(id);
            continue;
          }
          if (row.status === 'used') {
            if (row.runId === runId) used.push(id);
            else mismatched.push(id);
            continue;
          }
          if (row.status === 'reserved') {
            pending.push(row);
            used.push(id);
            continue;
          }
          mismatched.push(id);
        }
        if (!mismatched.length) {
          for (const row of pending) {
            row.status = 'used';
            row.runId = runId;
            store.movements.push({ offcutId: row.id, issueKey: token, runId });
          }
        }
        const layout = store.layouts.find((item) => item.id === runId);
        if (mismatched.length === 0 && layout && pending.length > 0 && !store.orders.some((order) => order.issueKey === token)) {
          store.orders.push({ issueKey: token, runId, contentHash: layout.contentHash });
        }
        save(store);
        if (options.dropFirstCommit && mismatched.length === 0 && !droppedCommits.has(token)) {
          droppedCommits.add(token);
          res.socket?.destroy();
          return;
        }
        send(mismatched.length ? 409 : 200, { used: mismatched.length ? [] : used, mismatched });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/cutlists/layout-runs') {
        const config = body.configJson as { issueKey?: string } | undefined;
        const issueKey = String(config?.issueKey ?? '');
        const existing = store.layouts.find((item) => item.issueKey === issueKey);
        if (existing) {
          send(200, { data: { id: existing.id } });
          return;
        }
        const id = store.layouts.length + 1;
        store.layouts.push({ id, issueKey, contentHash: String(body.contentHash ?? '') });
        save(store);
        send(200, { data: { id } });
        return;
      }
      send(404, { error: 'missing' });
    });
  });
  return new Promise<{ file: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      env.LAMNAPLUS_API_URL = `http://127.0.0.1:${port}/api`;
      const close = () => new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      });
      servers.push({ close });
      resolve({ file, close });
    });
  });
}

describe('factory replay rehearsal', () => {
  it('keeps one order after a dropped reply, loses the offcut race, and still has revision A', async () => {
    const { file } = await startStore(['offcut-race', 'offcut-a', 'offcut-b']);
    const [first, second] = await Promise.all([
      reserveNestOffcuts('rehearsal', ['offcut-race'], 'race-a'),
      reserveNestOffcuts('rehearsal', ['offcut-race'], 'race-b'),
    ]);
    const winners = [first, second].filter((result) => result.reserved.includes('offcut-race'));
    expect(winners).toHaveLength(1);
    const winner = first.reserved.includes('offcut-race') ? 'race-a' : 'race-b';
    const layout = await createProjectLayoutRun('rehearsal', {
      configJson: { issueKey: winner },
      contentHash: 'race-hash',
    });
    const committed = await commitReservedOffcuts('rehearsal', ['offcut-race'], layout.id, winner);
    expect(committed.used).toEqual(['offcut-race']);
    const loser = winner === 'race-a' ? 'race-b' : 'race-a';
    const lost = await commitReservedOffcuts('rehearsal', ['offcut-race'], layout.id, loser);
    expect(lost.mismatched).toContain('offcut-race');
    const otherRun = await commitReservedOffcuts('rehearsal', ['offcut-race'], layout.id + 11, winner);
    expect(otherRun.mismatched).toContain('offcut-race');
    const racedStore = JSON.parse(readFileSync(file, 'utf8')) as Store;
    expect(racedStore.movements.filter((row) => row.offcutId === 'offcut-race')).toHaveLength(1);
    expect(racedStore.offcuts.find((row) => row.id === 'offcut-race')?.runId).toBe(layout.id);

    const receipts: Receipt[] = [];
    const issue = async (issueKey: string, offcutId: string, dropReply: boolean) => {
      const reserved = await reserveNestOffcuts('rehearsal', [offcutId], issueKey);
      expect(reserved.reserved).toContain(offcutId);
      const run = await createProjectLayoutRun('rehearsal', {
        configJson: { issueKey },
        contentHash: `hash-${issueKey}`,
      });
      const result = await commitReservedOffcuts('rehearsal', [offcutId], run.id, issueKey);
      expect(result.used).toEqual([offcutId]);
      if (dropReply) throw new Error('reply dropped after commit');
      receipts.push({ issueKey, receipt: 'accepted', contentHash: `hash-${issueKey}` });
    };

    await expect(issue('rev-A', 'offcut-a', true)).rejects.toThrow(/dropped/);
    expect(receipts).toHaveLength(0);
    await issue('rev-A', 'offcut-a', false);
    await issue('rev-B', 'offcut-b', false);
    const revisionA = receipts.find((item) => item.issueKey === 'rev-A');
    expect(revisionA?.contentHash).toBe('hash-rev-A');
    if (revisionA) revisionA.receipt = 'superseded';

    const store = JSON.parse(readFileSync(file, 'utf8')) as Store;
    expect(store.orders.filter((order) => order.issueKey === 'rev-A')).toHaveLength(1);
    expect(store.movements.filter((row) => row.issueKey === 'rev-A')).toHaveLength(1);
    expect(store.layouts.filter((row) => row.issueKey === 'rev-A')).toHaveLength(1);
    expect(store.orders.filter((order) => order.issueKey === 'race-a' || order.issueKey === 'race-b')).toHaveLength(1);
    expect(revisionA).toMatchObject({ receipt: 'superseded', contentHash: 'hash-rev-A' });
    expect(receipts.find((item) => item.issueKey === 'rev-B')).toMatchObject({ receipt: 'accepted' });
  });

  it('stops the design process after Plus commits, then the restarted process keeps one order', async () => {
    const { file } = await startStore(['offcut-race', 'offcut-a', 'offcut-b'], { dropFirstCommit: true });
    const receiptFile = path.join(path.dirname(file), 'receipts.jsonl');
    writeFileSync(receiptFile, '');
    const tsxCandidates = [
      path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs'),
      path.resolve(process.cwd(), '../node_modules/tsx/dist/cli.mjs'),
    ];
    const tsx = tsxCandidates.find((candidate) => existsSync(candidate));
    expect(tsx).toBeTruthy();
    const run = (issueKey: string, offcutId: string) => new Promise<number>((resolve, reject) => {
      const child = spawn(process.execPath, [tsx!, 'src/services/replay-process-main.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          LAMNAPLUS_API_URL: env.LAMNAPLUS_API_URL,
          REPLAY_ISSUE: issueKey,
          REPLAY_OFFCUT: offcutId,
          REPLAY_RECEIPT: receiptFile,
        },
      });
      let stderr = '';
      child.stderr?.on('data', (chunk) => { stderr += String(chunk); });
      const timer = setTimeout(() => child.kill(), 45_000);
      child.on('error', reject);
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code === 1) reject(new Error(stderr || 'design process failed'));
        else resolve(code ?? 1);
      });
    });
    const raced = await Promise.all([run('race-a', 'offcut-race'), run('race-b', 'offcut-race')]);
    expect(raced, `process codes ${raced.join(',')}`).toEqual(expect.arrayContaining([2, 3]));
    const racedStore = JSON.parse(readFileSync(file, 'utf8')) as Store;
    const winner = racedStore.orders[0]?.issueKey ?? '';
    expect(await run(winner, 'offcut-race')).toBe(0);
    expect(await run('rev-A', 'offcut-a')).toBe(3);
    expect(await run('rev-A', 'offcut-a')).toBe(0);
    expect(await run('rev-B', 'offcut-b')).toBe(3);
    expect(await run('rev-B', 'offcut-b')).toBe(0);
    const receipts = readFileSync(receiptFile, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Receipt);
    const revisionA = receipts.find((item) => item.issueKey === 'rev-A');
    expect(revisionA?.contentHash).toBe('hash-rev-A');
    if (revisionA) revisionA.receipt = 'superseded';
    const store = JSON.parse(readFileSync(file, 'utf8')) as Store;
    expect(store.orders.filter((order) => order.issueKey === 'rev-A')).toHaveLength(1);
    expect(store.movements.filter((row) => row.issueKey === 'rev-A')).toHaveLength(1);
    expect(store.layouts.filter((row) => row.issueKey === 'rev-A')).toHaveLength(1);
    expect(store.movements.filter((row) => row.issueKey === winner)).toHaveLength(1);
    expect(revisionA).toMatchObject({ receipt: 'superseded', contentHash: 'hash-rev-A' });
    expect(receipts.find((item) => item.issueKey === 'rev-B')?.receipt).toBe('accepted');
  }, 120_000);
});
