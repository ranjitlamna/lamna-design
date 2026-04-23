import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../stores/auth.store';

export interface PresencePeer {
  userId: string;
  cursor?: { x: number; y: number };
}

interface PresenceOptions {
  designId: string | null;
  enabled?: boolean;
}

/**
 * Lightweight presence hook. Connects to /ws/design/:id with the in-memory
 * access token, exposes peers + a sendCursor(x, y) function. CRDT integration
 * (Yjs) lands on top of the same socket via the 'op' message kind.
 */
export function usePresence({ designId, enabled = true }: PresenceOptions) {
  const accessToken = useAuthStore((s) => s.token);
  const [peers, setPeers] = useState<Record<string, PresencePeer>>({});
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const lastCursorSentRef = useRef(0);

  useEffect(() => {
    if (!enabled || !designId || !accessToken) return;

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const host = import.meta.env.VITE_WS_HOST ?? window.location.host;
    const url = `${proto}://${host}/ws/design/${designId}?token=${encodeURIComponent(accessToken)}`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => setConnected(true);
    ws.onclose = () => {
      setConnected(false);
      setPeers({});
    };
    ws.onerror = () => setConnected(false);

    ws.onmessage = (ev) => {
      let msg: { type?: string; [k: string]: unknown };
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
      } catch {
        return;
      }
      switch (msg.type) {
        case 'hello': {
          const incoming = (msg.peers as PresencePeer[]) ?? [];
          setPeers(Object.fromEntries(incoming.map((p) => [p.userId, p])));
          break;
        }
        case 'peer_join': {
          const p = msg.peer as PresencePeer;
          if (p?.userId) setPeers((prev) => ({ ...prev, [p.userId]: p }));
          break;
        }
        case 'peer_leave': {
          const p = msg.peer as PresencePeer;
          if (p?.userId)
            setPeers((prev) => {
              const next = { ...prev };
              delete next[p.userId];
              return next;
            });
          break;
        }
        case 'cursor': {
          const peerId = msg.peerId as string;
          const x = msg.x as number;
          const y = msg.y as number;
          if (peerId && Number.isFinite(x) && Number.isFinite(y)) {
            setPeers((prev) => ({
              ...prev,
              [peerId]: { ...(prev[peerId] ?? { userId: peerId }), cursor: { x, y } },
            }));
          }
          break;
        }
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [designId, accessToken, enabled]);

  const sendCursor = (x: number, y: number) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - lastCursorSentRef.current < 50) return; // throttle to 20Hz
    lastCursorSentRef.current = now;
    ws.send(JSON.stringify({ type: 'cursor', x, y }));
  };

  return { peers: Object.values(peers), connected, sendCursor };
}
