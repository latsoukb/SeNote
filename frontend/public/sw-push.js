/* Notifications des messages d'amis (édition publique). Aucun cache, aucune interception des pages. */
/* eslint-disable no-restricted-globals */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const openWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
// Safari retire l'abonnement d'un site qui reçoit sans rien afficher.
const isApple = () => /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let data;
      try {
        data = event.data.json();
      } catch {
        data = {};
      }
      const inApp = (await openWindows()).some((w) => w.visibilityState === 'visible');
      // Dans l'app, la pastille et la discussion suffisent.
      if (inApp && !isApple()) return;
      const tag = `msg:${data.from || ''}`;
      const name = data.title || 'SeNote';
      await self.registration.showNotification(data.unread > 1 ? `${name} (${data.unread} messages)` : name, {
        body: data.body || 'Nouveau message',
        tag, // une seule notification par ami, remplacée à chaque message
        renotify: true,
        icon: new URL('icons/icon-192.png', self.registration.scope).href,
        data: { from: data.from || null },
      });
      if (inApp) (await self.registration.getNotifications({ tag })).forEach((n) => n.close());
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const from = event.notification.data?.from;
  event.waitUntil(
    (async () => {
      const windows = await openWindows();
      const target = windows.find((w) => w.visibilityState === 'visible') || windows[0];
      if (target) {
        try {
          await target.focus();
          target.postMessage({ type: 'senote-open-chat', from });
          return;
        } catch {
          /* fenêtre disparue : on en ouvre une */
        }
      }
      const url = new URL(self.registration.scope);
      url.searchParams.set('view', 'friends');
      if (from) url.searchParams.set('chat', from);
      await self.clients.openWindow(url.href);
    })()
  );
});
