/**
 * Lamna Web Push service worker (WS-D-26).
 *
 * Tiny by design: just listens for `push` and `notificationclick` events.
 * The server sends a JSON payload of shape:
 *   { title, body, href?, kind?, meta? }
 *
 * Click navigates to `href` (focusing an existing tab if one matches).
 */
/* eslint-env serviceworker */
/* global self, clients */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Lamna', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Lamna';
  const opts = {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { href: data.href || '/', kind: data.kind, meta: data.meta },
    tag: data.kind || 'lamna',
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const href = (event.notification.data && event.notification.data.href) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        try {
          const u = new URL(w.url);
          if (u.origin === self.location.origin) {
            w.focus();
            w.navigate(href);
            return;
          }
        } catch {
          /* ignore */
        }
      }
      return clients.openWindow(href);
    })
  );
});
