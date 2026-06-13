import type { BrowserContext } from '@playwright/test';

type WsClient = {
  userId: string;
  ws: import('@playwright/test').WebSocketRoute;
};

/** Minimal in-memory relay mimicking server presence broadcast for two-tab smokes. */
export async function setupPresenceWsRelay(context: BrowserContext) {
  const rooms = new Map<string, WsClient[]>();
  let userCounter = 0;

  await context.routeWebSocket(/\/ws\/design\//, (ws) => {
    const url = new URL(ws.url());
    const designId = url.pathname.split('/').pop() ?? 'unknown';
    const userId = `e2e-u${++userCounter}`;

    const client: WsClient = { userId, ws };
    const room = rooms.get(designId) ?? [];
    room.push(client);
    rooms.set(designId, room);

    ws.send(
      JSON.stringify({
        type: 'hello',
        userId,
        peers: room.filter((c) => c !== client).map((c) => ({ userId: c.userId })),
        yjsState: '',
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
        msg = JSON.parse(String(message));
      } catch {
        return;
      }
      if (!msg.type) return;
      const relay = ['cursor', 'camera', 'selection', 'selection_clear'];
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
