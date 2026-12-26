/* Notifications : messages, invitations, envois, rappels (édition publique). Aucun cache, aucune interception des pages. */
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
      const windows = await openWindows();
      // L'app ouverte relit tout de suite ses listes, sans attendre.
      windows.forEach((w) => w.postMessage({ type: 'senote-refresh' }));
      const inApp = windows.some((w) => w.visibilityState === 'visible');
      const notice = data.type && data.type !== 'message';
      // Dans l'app, la pastille suffit. Un rappel, lui, s'affiche toujours.
      if (inApp && !isApple() && data.type !== 'planning') return;
      const tag = notice ? data.tag : `msg:${data.from || ''}`;
      const name = data.title || 'SeNote';
      await self.registration.showNotification(data.unread > 1 ? `${name} (${data.unread} messages)` : name, {
        body: data.body || 'Nouveau message',
        tag, // une seule notification par ami ou par rappel, remplacée à chaque fois
        renotify: true,
        icon: new URL('icons/icon-192.png', self.registration.scope).href,
        data: notice ? { url: data.url } : { from: data.from || null },
      });
      if (inApp && data.type !== 'planning') (await self.registration.getNotifications({ tag })).forEach((n) => n.close());
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { from, url: path } = event.notification.data || {};
  event.waitUntil(
    (async () => {
      const windows = await openWindows();
      const target = windows.find((w) => w.visibilityState === 'visible') || windows[0];
      if (target) {
        try {
          await target.focus();
          target.postMessage(path ? { type: 'senote-open', url: path } : { type: 'senote-open-chat', from });
          return;
        } catch {
          /* fenêtre disparue : on en ouvre une */
        }
      }
      const url = new URL(self.registration.scope);
      if (path) url.search = path;
      else {
        url.searchParams.set('view', 'friends');
        if (from) url.searchParams.set('chat', from);
      }
      await self.clients.openWindow(url.href);
    })()
  );
});
