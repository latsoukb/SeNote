/* 1. Notifications : messages, invitations, envois, rappels (édition publique).
   2. Ouverture sans Internet : une copie de l'application, prise seulement quand le réseau ne répond pas. */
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
      const always = data.type === 'planning';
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

/* ── Sans Internet ──
   Les pages viennent toujours du réseau d'abord : une nouvelle version arrive dès qu'il répond, et personne ne
   reste bloqué sur une ancienne. Les fichiers de `static/` ont leur empreinte dans leur nom : jamais périmés. */
const APP_CACHE = 'senote-app-v1';
const PAGE_WAIT_MS = 5000;
const at = (path) => new URL(path, self.registration.scope).href;
const KEPT_KEY = '__garde';
const IGNORE = { ignoreSearch: true, ignoreVary: true };
const REUSED = ['pdf.worker.mjs', 'app-config.json', 'manifest.json', 'favicon.png', 'fonts/', 'templates/', 'icons/', 'entry/', 'sounds/'];

const keep = async (request, response) => {
  if (response.status !== 200 || response.type === 'opaque') return;
  try {
    await (await caches.open(APP_CACHE)).put(request, response);
  } catch {
    /* plus de place : l'application marche, avec Internet */
  }
};
const kept = async (request) => (await caches.open(APP_CACHE)).match(request, IGNORE);

/** L'application entière : ses fichiers d'abord, la page à la fin. Coupé en route, l'ancienne copie reste entière. */
const keepApp = async () => {
  const cache = await caches.open(APP_CACHE);
  const [listing, page] = await Promise.all([fetch(at('asset-manifest.json'), { cache: 'no-cache' }), fetch(at('./'), { cache: 'no-cache' })]);
  if (!listing.ok || !page.ok || page.redirected) return;
  const { files } = await listing.json();
  const text = await page.clone().text();
  if (!text.includes(files['main.js'])) return; // mise en ligne en cours : la prochaine ouverture recommencera
  const wanted = [...new Set([...Object.values(files).filter((f) => /\.(js|css|woff2?)$/.test(f)).map((f) => new URL(f, self.registration.scope).href), at('pdf.worker.mjs')])];
  for (const url of wanted) {
    if (url !== at('pdf.worker.mjs') && (await cache.match(url))) continue;
    const response = await fetch(url);
    if (!response.ok) return;
    await cache.put(url, response);
  }
  await cache.put(at('./'), page);
  // Les fichiers de la version d'avant restent pour les onglets encore ouverts ; ceux d'avant encore partent.
  const before = await cache.match(at(KEPT_KEY)).then((r) => (r ? r.json() : [])).catch(() => []);
  if (before[0]?.includes(files['main.js'])) return;
  const versions = [wanted.concat(files['main.js']), ...before].slice(0, 2);
  await cache.put(at(KEPT_KEY), new Response(JSON.stringify(versions)));
  const alive = new Set(versions.flat());
  for (const { url } of await cache.keys()) if (url.startsWith(at('static/')) && !alive.has(url)) await cache.delete(url);
};

let keeping = null;
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'senote-keep-app') return;
  keeping = keeping || keepApp().catch(() => {}).finally(() => { keeping = null; });
  event.waitUntil(keeping);
});

const openPage = async (request) => {
  const { pathname } = new URL(request.url);
  const copy = await kept(/\.html$/.test(pathname) ? request : at('./'));
  if (!copy) return fetch(request);
  const network = fetch(request).then((r) => (r.status >= 500 ? copy : r));
  const slow = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS, copy));
  return Promise.race([network, slow]).catch(() => copy);
};
const openStatic = async (request) => {
  const copy = await kept(request);
  if (copy) return copy;
  const response = await fetch(request);
  keep(request, response.clone());
  return response;
};
const openReused = async (request) => {
  try {
    const response = await fetch(request);
    keep(request, response.clone());
    return response;
  } catch (e) {
    const copy = await kept(request);
    if (copy) return copy;
    throw e;
  }
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range') || !request.url.startsWith(self.registration.scope)) return;
  const path = request.url.slice(self.registration.scope.length);
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (path.startsWith('static/')) event.respondWith(openStatic(request));
  else if (REUSED.some((p) => path.startsWith(p))) event.respondWith(openReused(request));
});
