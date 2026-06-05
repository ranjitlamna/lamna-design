import { useCallback, useEffect, useState } from 'react';
import { designApi } from '../lib/api';

/**
 * WS-D-26 — Web Push (VAPID) client hook.
 *
 * Registers `/sw.js`, fetches the server-side public key from
 * `/me/push-config`, and exposes `subscribe()` / `unsubscribe()` so the
 * notification-prefs panel can wire a single toggle. Does nothing in
 * environments without `Notification` / `serviceWorker` / `PushManager`.
 */
export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const norm = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(norm);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type PushState =
  | 'unsupported'
  | 'denied'
  | 'not-configured'
  | 'idle'
  | 'subscribed'
  | 'pending'
  | 'error';

export function useWebPush() {
  const [state, setState] = useState<PushState>('idle');
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSupported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  useEffect(() => {
    let cancelled = false;
    if (!isSupported) {
      setState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setState('denied');
    }
    (async () => {
      try {
        const cfg = await designApi.get<PushConfig>('/me/push-config').then((r) => r.data);
        if (cancelled) return;
        setConfig(cfg);
        if (!cfg.enabled || !cfg.publicKey) {
          setState((s) => (s === 'denied' ? s : 'not-configured'));
          return;
        }
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = await reg?.pushManager.getSubscription();
        if (sub) setState('subscribed');
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setState('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSupported]);

  const subscribe = useCallback(async () => {
    if (!isSupported) return;
    if (!config?.publicKey) return;
    setState('pending');
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'idle');
        return;
      }
      const reg =
        (await navigator.serviceWorker.getRegistration('/sw.js')) ??
        (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const rawKey = urlBase64ToUint8Array(config.publicKey);
      const applicationServerKey = new Uint8Array(rawKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await designApi.post('/me/push-subscriptions', {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        userAgent: navigator.userAgent.slice(0, 256),
      });
      setState('subscribed');
    } catch (e) {
      setError((e as Error).message);
      setState('error');
    }
  }, [config?.publicKey, isSupported]);

  const unsubscribe = useCallback(async () => {
    if (!isSupported) return;
    setState('pending');
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await designApi.delete(`/me/push-subscriptions`, {
          params: { endpoint: sub.endpoint },
        });
        await sub.unsubscribe();
      }
      setState('idle');
    } catch (e) {
      setError((e as Error).message);
      setState('error');
    }
  }, [isSupported]);

  return { state, config, error, subscribe, unsubscribe, isSupported };
}
