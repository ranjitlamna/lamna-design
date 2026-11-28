import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { useAuthStore } from '../stores/auth.store';
import { attachDesignRealtime, type RealtimeMsg } from '../lib/designRealtime';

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

/**
 * Yjs-over-WebSocket collaboration hook. Shares the presence socket (D8).
 * `doc` is React state so observers attach to the live instance after Strict Mode remount.
 */
export function useYjsCollab(designId: string | null, enabled = true) {
  const accessToken = useAuthStore((s) => s.token);
  const [connected, setConnected] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [doc, setDoc] = useState<Y.Doc | null>(null);

  useEffect(() => {
    if (!enabled || !designId || !accessToken) {
      setDoc(null);
      setConnected(false);
      setHydrated(false);
      return;
    }

    const live = new Y.Doc();
    let receivedHello = false;
    setHydrated(false);
    setDoc(live);

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const host = import.meta.env.VITE_WS_HOST ?? window.location.host;
    const url = `${proto}://${host}/ws/design/${designId}?token=${encodeURIComponent(accessToken)}`;
    const NETWORK_ORIGIN = 'yjs-net';

    const { send, detach } = attachDesignRealtime(designId, url, {
      onOpen: () => setConnected(true),
      onClose: () => {
        setConnected(false);
      },
      onMessage: (msg: RealtimeMsg) => {
        switch (msg.type) {
          case 'hello': {
            const stateB64 = typeof msg.yjsState === 'string' ? msg.yjsState : null;
            if (stateB64) {
              try {
                const buf = base64ToUint8(stateB64);
                if (buf.byteLength > 0) {
                  Y.applyUpdate(live, buf, NETWORK_ORIGIN);
                  if (receivedHello) {
                    // Replay only operations missing from the server after a disconnect.
                    const delta = Y.encodeStateAsUpdate(live, Y.encodeStateVectorFromUpdate(buf));
                    if (delta.length > 2) send({ type: 'yjs-update', update: uint8ToBase64(delta) });
                  }
                }
              } catch {
                /* malformed bootstrap */
              }
            }
            receivedHello = true;
            setHydrated(true);
            break;
          }
          case 'yjs-update': {
            const updateB64 = typeof msg.update === 'string' ? msg.update : null;
            if (!updateB64) break;
            try {
              Y.applyUpdate(live, base64ToUint8(updateB64), NETWORK_ORIGIN);
            } catch {
              /* malformed update */
            }
            break;
          }
        }
      },
    });

    const onLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === NETWORK_ORIGIN) return;
      send({ type: 'yjs-update', update: uint8ToBase64(update) });
    };
    live.on('update', onLocalUpdate);

    return () => {
      live.off('update', onLocalUpdate);
      live.destroy();
      detach();
    };
  }, [designId, accessToken, enabled]);

  return { doc, connected, hydrated };
}
