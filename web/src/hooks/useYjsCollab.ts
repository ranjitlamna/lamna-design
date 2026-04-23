import { useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { useAuthStore } from '../stores/auth.store';

/**
 * Yjs-over-WebSocket collaboration hook.
 *
 * Connects to the same `/ws/design/:id` endpoint that `usePresence` uses, but
 * speaks the new `yjs-update` channel instead of the opaque `op` re-broadcast.
 * The server keeps an authoritative `Y.Doc` per design and bootstraps late
 * joiners via `hello.yjsState`.
 *
 * Returned `doc` is a stable {@link Y.Doc} reference for the lifetime of the
 * hook (one per `designId`). Callers can attach maps / arrays / text types
 * onto it (e.g. `doc.getMap('design')`) and observe with the standard Yjs
 * APIs — local mutations are diffed and pushed automatically; remote updates
 * are applied transparently.
 */
export function useYjsCollab(designId: string | null, enabled = true) {
  const accessToken = useAuthStore((s) => s.token);
  const [connected, setConnected] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const docRef = useRef<Y.Doc | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // Lazy-init the doc so the hook returns a stable reference even before
  // the socket connects — callers can start observing immediately.
  if (!docRef.current && designId && enabled) {
    docRef.current = new Y.Doc();
  }

  useEffect(() => {
    if (!enabled || !designId || !accessToken) return;
    const doc = docRef.current ?? new Y.Doc();
    docRef.current = doc;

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

    // Tag updates that originate from the network so we don't echo them back.
    const NETWORK_ORIGIN = ws;

    const onLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === NETWORK_ORIGIN) return;
      if (ws.readyState !== WebSocket.OPEN) return;
      const b64 = uint8ToBase64(update);
      ws.send(JSON.stringify({ type: 'yjs-update', update: b64 }));
    };
    doc.on('update', onLocalUpdate);

    ws.onopen = () => setConnected(true);
    ws.onclose = () => {
      setConnected(false);
      setHydrated(false);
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
          const stateB64 = typeof msg.yjsState === 'string' ? msg.yjsState : null;
          if (stateB64) {
            try {
              const buf = base64ToUint8(stateB64);
              Y.applyUpdate(doc, buf, NETWORK_ORIGIN);
            } catch {
              /* malformed bootstrap — ignore */
            }
          }
          setHydrated(true);
          break;
        }
        case 'yjs-update': {
          const updateB64 = typeof msg.update === 'string' ? msg.update : null;
          if (!updateB64) break;
          try {
            const buf = base64ToUint8(updateB64);
            Y.applyUpdate(doc, buf, NETWORK_ORIGIN);
          } catch {
            /* malformed update — ignore */
          }
          break;
        }
      }
    };

    return () => {
      doc.off('update', onLocalUpdate);
      ws.close();
      wsRef.current = null;
      // Note: we deliberately keep the Y.Doc alive across reconnects within the
      // same hook lifetime so observers don't lose their references.
    };
  }, [designId, accessToken, enabled]);

  // When designId changes or the hook unmounts, drop the doc.
  useEffect(() => {
    return () => {
      if (docRef.current) {
        docRef.current.destroy();
        docRef.current = null;
      }
    };
  }, [designId]);

  return {
    doc: docRef.current,
    connected,
    /** True after the server has sent its initial state vector. Until this
     *  flips, local writes are still buffered into the doc but won't have
     *  remote history merged in yet. */
    hydrated,
  };
}

function uint8ToBase64(arr: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < arr.length; i += chunk) {
    bin += String.fromCharCode(...arr.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
