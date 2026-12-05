import type { Server as HttpServer, IncomingMessage } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import { DesignStateSchema, JwtPayloadSchema } from '@lamna/types';
import { recordDrawingReferences } from '@lamna/parametric';
import { assertCatalogPlacementsAllowed } from '../services/catalog-placement.js';
import { lockDesignVersionHead } from '../services/design-version-head.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { prisma } from '../db.js';
import { resolveOrgIdFromProfile } from '../services/lamnaplus.service.js';
import { verifyShareTokenActive } from '../services/share.service.js';
import { parseWorkflowLock } from '../services/workflow-lock.js';
import { mergeCollabMapsIntoState, seedYDocFromDesignState } from './yjsSnapshot.js';
import { COLLAB_PERSIST_DEBOUNCE_MS } from './collabPersist.js';

/**
 * Presence + collaboration layer.
 *
 * Wire format (JSON):
 *  - hello: server -> client { type: 'hello', userId, peers, yjsState? (base64) }
 *  - peer_join / peer_leave: server -> client { type, peer }
 *  - cursor: bidirectional { type: 'cursor', peerId?, x, y, roomId? }
 *  - op: bidirectional { type: 'op', op } - legacy opaque payload re-broadcast
 *  - snapshot: client -> server { type: 'snapshot', state, parentVersionId? }
 *  - yjs-update: bidirectional { type: 'yjs-update', update (base64) } -
 *      Yjs CRDT update bytes. The server keeps an authoritative `Y.Doc` per
 *      design, applies remote updates to it, and rebroadcasts to other peers.
 *      Debounced persist merges the rooms/floors/buildings maps into the JSON
 *      DesignVersion. It does not write `yjs:` bytes (`parseState` expects JSON).
 *
 * The legacy `op` channel stays so the existing rebroadcast clients keep
 * working during the rollout; new clients should prefer `yjs-update`.
 */

interface Peer {
  ws: WebSocket;
  userId: string;
  orgId: string;
  designId: string;
  readOnly?: boolean;
  name?: string;
}

const SNAPSHOT_EVERY_OPS = 50;
// Coalesce a burst of Yjs updates, then write. The last peer and process
// shutdown flush immediately. A hard kill can drop only this window.
const rooms = new Map<string, Set<Peer>>();
const opCounters = new Map<string, number>();

/**
 * Per-design Yjs state. Lives in memory while the room is occupied.
 * Debounce writes a JSON DesignVersion (not `yjs:` bytes) so a restart
 * can restore edits that never reached REST autosave.
 */
interface YjsRoom {
  doc: Y.Doc;
  dirty: boolean;
  saveTimer: NodeJS.Timeout | null;
  inFlight: Promise<void> | null;
  lastOrgId: string | null;
  lastUserId: string | null;
}
const yjsRooms = new Map<string, YjsRoom>();
const YJS_PREFIX = 'yjs:';

function getOrCreateYjsRoom(designId: string): YjsRoom {
  let room = yjsRooms.get(designId);
  if (!room) {
    room = {
      doc: new Y.Doc(),
      dirty: false,
      saveTimer: null,
      inFlight: null,
      lastOrgId: null,
      lastUserId: null,
    };
    yjsRooms.set(designId, room);
  }
  return room;
}

async function loadYjsRoom(
  designId: string,
  orgId: string
): Promise<YjsRoom> {
  const room = getOrCreateYjsRoom(designId);
  if (room.doc.store.clients.size > 0) return room; // already hydrated
  try {
    const design = await prisma.design.findFirst({
      where: { id: designId, orgId },
      include: { currentVersion: true },
    });
    const state = design?.currentVersion?.state;
    if (state && state.startsWith(YJS_PREFIX)) {
      const buf = Buffer.from(state.slice(YJS_PREFIX.length), 'base64');
      Y.applyUpdate(room.doc, buf);
    } else if (state) {
      seedYDocFromDesignState(room.doc, state);
    }
  } catch (err) {
    logger.warn({ err, designId }, 'failed to hydrate Yjs doc from DesignVersion');
  }
  return room;
}

function scheduleYjsPersist(
  designId: string,
  orgId: string,
  userId: string
) {
  const room = getOrCreateYjsRoom(designId);
  room.dirty = true;
  room.lastOrgId = orgId;
  room.lastUserId = userId;
  if (room.saveTimer || room.inFlight) return;
  room.saveTimer = setTimeout(() => {
    room.saveTimer = null;
    void flushYjsRoom(designId);
  }, COLLAB_PERSIST_DEBOUNCE_MS);
}

async function flushYjsRoom(designId: string): Promise<void> {
  const room = yjsRooms.get(designId);
  if (!room) return;
  if (room.saveTimer) {
    clearTimeout(room.saveTimer);
    room.saveTimer = null;
  }
  if (room.inFlight) await room.inFlight;
  const current = yjsRooms.get(designId);
  if (!current?.dirty || !current.lastOrgId || !current.lastUserId) return;
  const orgId = current.lastOrgId;
  const userId = current.lastUserId;
  current.dirty = false;
  const pending = persistSnapshot(designId, orgId, userId, { doc: current.doc })
    .then((ok) => {
      if (!ok) {
        const again = yjsRooms.get(designId);
        if (again) again.dirty = true;
      }
    })
    .finally(() => {
      const again = yjsRooms.get(designId);
      if (!again) return;
      again.inFlight = null;
      if (again.dirty && again.lastOrgId && again.lastUserId && !again.saveTimer) {
        scheduleYjsPersist(designId, again.lastOrgId, again.lastUserId);
      }
    });
  current.inFlight = pending;
  await pending;
}

/** Write every dirty collab room before the process exits. */
export async function flushAllYjsSnapshots(): Promise<void> {
  await Promise.all([...yjsRooms.keys()].map((id) => flushYjsRoom(id)));
}

function tokenFromCookie(header?: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'auth_token') return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function authFromUrl(
  req: IncomingMessage
): Promise<{ userId: string; orgId: string; designId: string; readOnly?: boolean } | null> {
  try {
    const url = new URL(req.url ?? '/', 'ws://localhost');
    if (!url.pathname.startsWith('/ws/design/')) return null;
    const designId = url.pathname.replace('/ws/design/', '');
    if (!designId) return null;
    const shareToken = url.searchParams.get('shareToken') ?? url.searchParams.get('t');
    if (shareToken) {
      const payload = await verifyShareTokenActive(shareToken);
      if (!payload || payload.designId !== designId) return null;
      return {
        userId: `share:${randomUUID()}`,
        orgId: payload.orgId,
        designId,
        readOnly: true,
      };
    }
    const token =
      url.searchParams.get('token') ?? tokenFromCookie(req.headers.cookie);
    if (!token) return null;
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: [env.JWT_ALGORITHM] });
    const payload = JwtPayloadSchema.parse(decoded);
    let orgId = payload.orgId;
    if (!orgId) orgId = (await resolveOrgIdFromProfile(token)) ?? undefined;
    if (!orgId) orgId = `user-${payload.userId}`;
    return { userId: payload.userId, orgId, designId };
  } catch {
    return null;
  }
}

function broadcast(designId: string, msg: unknown, except?: WebSocket) {
  const peers = rooms.get(designId);
  if (!peers) return;
  const data = JSON.stringify(msg);
  for (const p of peers) {
    if (p.ws !== except && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(data);
    }
  }
}

async function persistSnapshot(
  designId: string,
  orgId: string,
  userId: string,
  incoming: { doc: Y.Doc } | { state: unknown }
): Promise<boolean> {
  try {
    await prisma.$transaction(async (tx) => {
      const design = await lockDesignVersionHead(tx, orgId, designId);
      if (!design) return;
      const workflowLock = parseWorkflowLock(design.workflowLock);
      if (workflowLock) {
        logger.info({ designId, workflowLock }, 'collab snapshot skipped; workflow lock');
        return;
      }
      const raw = design.currentVersion?.state;
      let previous: unknown;
      if (raw && !raw.startsWith(YJS_PREFIX)) {
        try { previous = JSON.parse(raw); } catch { /* legacy version could not seed the room */ }
      }
      let state: unknown;
      if ('doc' in incoming) {
        const merged = mergeCollabMapsIntoState(previous, incoming.doc);
        if (!merged?.changed) return;
        state = merged.next;
      } else state = incoming.state;
      // The room snapshot and register must refer to the same database head.
      // Older clients may submit geometry without the reserved drawing numbers.
      if (previous && typeof previous === 'object' && ('rooms' in previous || 'drawingSheetNumbers' in previous || 'drawingLightNumbers' in previous)) {
        const prior = DesignStateSchema.safeParse(previous);
        const next = DesignStateSchema.safeParse(state);
        if (!next.success || !prior.success) return;
        state = recordDrawingReferences(next.data, next.data.sheets, prior.data);
      }
      const serialized = JSON.stringify(state);
      if (serialized === raw) return;
      const nextState = DesignStateSchema.safeParse(state);
      const priorState = DesignStateSchema.safeParse(previous);
      if (nextState.success) {
        await assertCatalogPlacementsAllowed(orgId, priorState.success ? priorState.data : null, nextState.data, userId);
      }
      const newRev = (design.currentVersion?.revision ?? 0) + 1;
      const version = await tx.designVersion.create({
        data: {
          designId,
          revision: newRev,
          state: serialized,
          authorId: userId,
          message: 'auto-snapshot (collab)',
        },
      });
      await tx.design.update({
        where: { id: designId },
        data: { currentVersionId: version.id },
      });
    });
    return true;
  } catch (err) {
    logger.warn({ err, designId }, 'collab snapshot persist failed');
    return false;
  }
}

export function attachPresence(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/ws/design/')) {
      socket.destroy();
      return;
    }
    void authFromUrl(req).then((auth) => {
      if (!auth) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, auth);
      });
    });
  });

  wss.on(
    'connection',
    (
      ws: WebSocket,
      _req: IncomingMessage,
      auth: { userId: string; orgId: string; designId: string; readOnly?: boolean }
    ) => {
      const peer: Peer = { ws, ...auth };
      const set = rooms.get(auth.designId) ?? new Set<Peer>();
      set.add(peer);
      rooms.set(auth.designId, set);

      // Hydrate (or reuse) the Yjs doc for this design and bootstrap the new
      // peer with the current state vector update. Late joiners replay the
      // entire history in one frame and are then live.
      void loadYjsRoom(auth.designId, auth.orgId).then((yroom) => {
        const update = Y.encodeStateAsUpdate(yroom.doc);
        ws.send(
          JSON.stringify({
            type: 'hello',
            userId: auth.userId,
            peers: [...set].filter((p) => p !== peer).map((p) => ({ userId: p.userId })),
            yjsState: Buffer.from(update).toString('base64'),
          })
        );
      });
      broadcast(auth.designId, { type: 'peer_join', peer: { userId: auth.userId } }, ws);

      ws.on('message', async (raw) => {
        let msg: { type?: string; [k: string]: unknown };
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }
        if (!msg.type) return;

        switch (msg.type) {
          case 'cursor':
          case 'camera':
          case 'selection':
          case 'selection_clear':
            broadcast(
              auth.designId,
              { ...msg, peerId: auth.userId },
              ws
            );
            break;
          case 'op':
            if (auth.readOnly) break;
            broadcast(auth.designId, { ...msg, peerId: auth.userId }, ws);
            if (msg.type === 'op') {
              const n = (opCounters.get(auth.designId) ?? 0) + 1;
              opCounters.set(auth.designId, n);
              if (n >= SNAPSHOT_EVERY_OPS && msg.state) {
                opCounters.set(auth.designId, 0);
                void persistSnapshot(auth.designId, auth.orgId, auth.userId, { state: msg.state });
              }
            }
            break;
          case 'snapshot':
            if (auth.readOnly) break;
            if (msg.state) {
              await persistSnapshot(auth.designId, auth.orgId, auth.userId, { state: msg.state });
              opCounters.set(auth.designId, 0);
            }
            break;
          case 'yjs-update': {
            if (auth.readOnly) break;
            // Apply update to the authoritative server doc, rebroadcast to
            // peers, then schedule a debounced persist. We deliberately keep
            // origin tagging minimal — the wire payload already carries
            // peerId for cursor/op clients that care.
            const updateB64 = msg.update;
            if (typeof updateB64 !== 'string') break;
            try {
              const yroom = getOrCreateYjsRoom(auth.designId);
              const buf = Buffer.from(updateB64, 'base64');
              Y.applyUpdate(yroom.doc, buf, ws); // ws as origin to avoid echo
              broadcast(
                auth.designId,
                { type: 'yjs-update', peerId: auth.userId, update: updateB64 },
                ws
              );
              scheduleYjsPersist(auth.designId, auth.orgId, auth.userId);
            } catch (err) {
              logger.warn({ err, designId: auth.designId }, 'invalid yjs-update payload');
            }
            break;
          }
        }
      });

      ws.on('close', () => {
        set.delete(peer);
        if (set.size === 0) {
          rooms.delete(auth.designId);
          const designId = auth.designId;
          void flushYjsRoom(designId).finally(() => {
            if ((rooms.get(designId)?.size ?? 0) > 0) return;
            const yroom = yjsRooms.get(designId);
            if (yroom && !yroom.dirty && !yroom.inFlight) yjsRooms.delete(designId);
          });
        }
        broadcast(auth.designId, { type: 'peer_leave', peer: { userId: auth.userId } });
      });
    }
  );

  logger.info('WebSocket presence layer attached at /ws/design/:id');
}
