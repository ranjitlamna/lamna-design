import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../stores/auth.store';

export interface PresenceCamera {
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export interface PresencePeer {
  userId: string;
  name?: string;
  cursor?: { x: number; y: number };
  selection?: { kind: string; id: string; roomId?: string; at?: number } | null;
  camera?: PresenceCamera;
}

interface PresenceOptions {
  designId: string | null;
  displayName?: string;
  enabled?: boolean;
  /** Public share links use signed share tokens instead of authenticated JWTs. */
  shareToken?: string | null;
}

/**
 * Lightweight presence hook. Connects to /ws/design/:id with the in-memory
 * access token, exposes peers + cursor/camera broadcast.
 */
export function usePresence({ designId, enabled = true, displayName, shareToken }: PresenceOptions) {
  const accessToken = useAuthStore((s) => s.token);
  const [peers, setPeers] = useState<Record<string, PresencePeer>>({});
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const lastCursorSentRef = useRef(0);
  const lastCameraSentRef = useRef(0);
  const lastSelectionSent = useRef(0);
  const myName = displayName?.trim() || undefined;

  useEffect(() => {
    if (!enabled || !designId || (!accessToken && !shareToken)) return;

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const host = import.meta.env.VITE_WS_HOST ?? window.location.host;
    const authQuery = accessToken
      ? `token=${encodeURIComponent(accessToken)}`
      : `shareToken=${encodeURIComponent(shareToken ?? '')}`;
    const url = `${proto}://${host}/ws/design/${designId}?${authQuery}`;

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
          if (p?.userId) setPeers((prev) => ({ ...prev, [p.userId]: { ...prev[p.userId], ...p } }));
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
          const name = msg.name as string | undefined;
          if (peerId && Number.isFinite(x) && Number.isFinite(y)) {
            setPeers((prev) => ({
              ...prev,
              [peerId]: { ...(prev[peerId] ?? { userId: peerId }), cursor: { x, y }, name },
            }));
          }
          break;
        }
        case 'camera': {
          const peerId = msg.peerId as string;
          const position = msg.position as PresenceCamera['position'] | undefined;
          const target = msg.target as PresenceCamera['target'] | undefined;
          const fov = msg.fov as number | undefined;
          if (peerId && position && target) {
            setPeers((prev) => ({
              ...prev,
              [peerId]: {
                ...(prev[peerId] ?? { userId: peerId }),
                camera: { position, target, fov },
              },
            }));
          }
          break;
        }
        case 'selection': {
          const peerId = msg.peerId as string;
          const kind = msg.kind as string;
          const idv = msg.id as string;
          const roomId = msg.roomId as string | undefined;
          if (peerId && kind && idv) {
            setPeers((prev) => ({
              ...prev,
              [peerId]: {
                ...(prev[peerId] ?? { userId: peerId }),
                selection: { kind, id: idv, roomId, at: Date.now() },
              },
            }));
          }
          break;
        }
        case 'selection_clear': {
          const peerId = msg.peerId as string;
          if (peerId) {
            setPeers((prev) => ({
              ...prev,
              [peerId]: { ...(prev[peerId] ?? { userId: peerId }), selection: null },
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
  }, [designId, accessToken, enabled, shareToken]);

  const sendCursor = useCallback((x: number, y: number) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - lastCursorSentRef.current < 50) return;
    lastCursorSentRef.current = now;
    ws.send(JSON.stringify({ type: 'cursor', x, y, ...(myName ? { name: myName } : {}) }));
  }, [myName]);

  const sendCamera = useCallback((camera: PresenceCamera) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - lastCameraSentRef.current < 400) return;
    lastCameraSentRef.current = now;
    ws.send(JSON.stringify({ type: 'camera', ...camera, ...(myName ? { name: myName } : {}) }));
  }, [myName]);

  const sendSelection = useCallback((s: { kind: string; id: string; roomId?: string } | null) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - lastSelectionSent.current < 80) return;
    lastSelectionSent.current = now;
    if (!s) {
      ws.send(JSON.stringify({ type: 'selection_clear' }));
    } else {
      ws.send(JSON.stringify({ type: 'selection', kind: s.kind, id: s.id, roomId: s.roomId }));
    }
  }, []);

  const peerList = useMemo(() => Object.values(peers), [peers]);

  return { peers: peerList, connected, sendCursor, sendCamera, sendSelection };
}
