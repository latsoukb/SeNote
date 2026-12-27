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
      // Une demande d'enseignant aussi : l'administrateur doit la voir tout de suite.
      const always = data.type === 'planning' || data.type === 'admin';
      if (inApp && !isApple() && !always) return;
      const tag = notice ? data.tag : `msg:${data.from || ''}`;
      const name = data.title || 'SeNote';
      await self.registration.showNotification(data.unread > 1 ? `${name} (${data.unread} messages)` : name, {
        body: data.body || 'Nouveau message',
        tag, // une seule notification par ami ou par rappel, remplacée à chaque fois
        renotify: true,
        icon: new URL('icons/icon-192.png', self.registration.scope).href,
        data: notice ? { url: data.url } : { from: data.from || null },
      });
      if (inApp && !always) (await self.registration.getNotifications({ tag })).forEach((n) => n.close());
    })()
  );
});

/* Où mène la notification touchée. Gardé aussi dans le cache : l'app le relit à son retour, même si le
   message s'est perdu (app en veille, rechargée, ou rouverte sur sa dernière page). */
const remember = async (path, at) => {
  try {
    const cache = await caches.open('senote-nav');
    await cache.put(new URL('__pending-open', self.registration.scope).href, new Response(JSON.stringify({ path, at })));
  } catch {
    /* sans cache : le message et l'adresse suffisent le plus souvent */
  }
};

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { from, url } = event.notification.data || {};
  const path = url || `view=friends${from ? `&chat=${encodeURIComponent(from)}` : ''}`;
  const at = Date.now();
  event.waitUntil(
    (async () => {
      const saved = remember(path, at);
      const windows = await openWindows();
      const target = windows.find((w) => w.visibilityState === 'visible') || windows[0];
      if (target) {
        try {
          await target.focus();
          await saved;
          target.postMessage({ type: 'senote-open', url: path, at });
          return;
        } catch {
          /* fenêtre disparue : on en ouvre une */
        }
      }
      await saved;
      const address = new URL(self.registration.scope);
      address.search = path;
      await self.clients.openWindow(address.href);
    })()
  );
});
