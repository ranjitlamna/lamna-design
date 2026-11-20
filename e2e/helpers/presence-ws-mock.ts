import type { BrowserContext } from '@playwright/test';
import * as Y from 'yjs';

type WsClient = {
  userId: string;
  ws: import('@playwright/test').WebSocketRoute;
};

function messageText(message: unknown): string {
  if (typeof message === 'string') return message;
  if (message instanceof Buffer) return message.toString('utf8');
  if (message instanceof ArrayBuffer) return Buffer.from(message).toString('utf8');
  return String(message);
}

/** Minimal in-memory relay mimicking server presence + Yjs broadcast for two-tab smokes. */
export async function setupPresenceWsRelay(context: BrowserContext) {
  const rooms = new Map<string, WsClient[]>();
  const ydocs = new Map<string, Y.Doc>();
  let userCounter = 0;

  await context.routeWebSocket(/\/ws\/design\//, (ws) => {
    const url = new URL(ws.url());
    const designId = url.pathname.split('/').pop() ?? 'unknown';
    const userId = `e2e-u${++userCounter}`;

    const client: WsClient = { userId, ws };
    const room = rooms.get(designId) ?? [];
    room.push(client);
    rooms.set(designId, room);

    if (!ydocs.has(designId)) ydocs.set(designId, new Y.Doc());
    const ydoc = ydocs.get(designId)!;
    const yjsState = Buffer.from(Y.encodeStateAsUpdate(ydoc)).toString('base64');

    ws.send(
      JSON.stringify({
        type: 'hello',
        userId,
        peers: room.filter((c) => c !== client).map((c) => ({ userId: c.userId })),
        yjsState,
      })
    );

    for (const other of room) {
      if (other !== client) {
        other.ws.send(JSON.stringify({ type: 'peer_join', peer: { userId } }));
      }
    }

    ws.onMessage((message) => {
      let msg: { type?: string; [k: string]: unknown };
      try {
        msg = JSON.parse(messageText(message));
      } catch {
        return;
      }
      if (!msg.type) return;
      if (msg.type === 'yjs-update' && typeof msg.update === 'string') {
        try {
          Y.applyUpdate(ydoc, Buffer.from(msg.update, 'base64'));
        } catch {
          /* ignore malformed */
        }
      }
      const relay = ['cursor', 'camera', 'selection', 'selection_clear', 'yjs-update'];
      if (!relay.includes(msg.type)) return;
      for (const other of room) {
        if (other !== client) {
          other.ws.send(JSON.stringify({ ...msg, peerId: userId }));
        }
      }
    });

    ws.onClose(() => {
      const r = rooms.get(designId) ?? [];
      const idx = r.indexOf(client);
      if (idx >= 0) r.splice(idx, 1);
      for (const other of r) {
        other.ws.send(JSON.stringify({ type: 'peer_leave', peer: { userId } }));
      }
    });
  });
}
