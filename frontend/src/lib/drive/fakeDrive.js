/** Faux Google Drive (requêtes HTTP de l'API v3) et faux appareils, pour les tests. */
import { applyChanges } from '../sync/workspaceChanges';
import { createAccountSync } from './accountSync';
import { createDriveClient } from './client';
import { createDriveRepo } from './repo';

const response = (status, value) => ({
  ok: status < 300,
  status,
  json: async () => (typeof value === 'string' ? JSON.parse(value) : value),
  text: async () => (typeof value === 'string' ? value : JSON.stringify(value ?? '')),
  blob: async () => value,
  headers: { get: () => null },
});

export const createFakeDrive = ({ limit = 15e9, clock = { t: 1_700_000_000_000 }, accountId = 'compte-1' } = {}) => {
  const files = new Map();
  const uploads = new Map();
  let seq = 0;
  const drive = { files, clock, limit, accountId, online: true, pageSize: 3, extraUsage: 0, log: [] };
  const sizeOf = (content) => (content?.size ?? String(content ?? '').length);
  drive.usage = () => drive.extraUsage + [...files.values()].reduce((s, f) => s + sizeOf(f.content), 0);
  const view = (f) => ({ id: f.id, name: f.name, size: String(sizeOf(f.content)), createdTime: new Date(f.created).toISOString(), appProperties: { ...f.appProperties } });
  const full = (extra) => drive.usage() + extra > drive.limit;
  const quota = () => response(403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } });
  const add = (meta, content) => {
    for (const [k, v] of Object.entries(meta.appProperties || {})) {
      if (k.length + String(v).length > 124) throw new Error(`propriété trop longue pour Drive : ${k}`);
    }
    seq += 1;
    const file = { id: `f${seq}`, name: meta.name, appProperties: meta.appProperties || {}, parents: meta.parents || [], content, created: clock.t };
    files.set(file.id, file);
    return file;
  };

  drive.fetch = async (url, init = {}) => {
    if (!drive.online) throw new TypeError('Failed to fetch');
    const u = new URL(url);
    const method = init.method || 'GET';
    drive.log.push(`${method} ${u.pathname}`);
    if (u.pathname.endsWith('/about')) {
      return response(200, { storageQuota: { limit: String(drive.limit), usage: String(drive.usage()) }, user: { emailAddress: 'eleve@example.com', permissionId: drive.accountId } });
    }
    if (u.pathname.startsWith('/upload/drive/v3/files')) {
      if (u.searchParams.get('uploadType') === 'multipart') {
        const boundary = init.headers['Content-Type'].split('boundary=')[1];
        const [meta, content] = init.body.split(`--${boundary}`).slice(1, 3).map((p) => p.slice(p.indexOf('\r\n\r\n') + 4, -2));
        if (full(content.length)) return quota();
        return response(200, view(add(JSON.parse(meta), content)));
      }
      if (method === 'POST') {
        const meta = JSON.parse(init.body);
        if (full(Number(init.headers['X-Upload-Content-Length']))) return quota();
        const session = `https://www.googleapis.com/upload/drive/v3/files/session?id=${(seq += 1)}`;
        uploads.set(session, meta);
        return { ...response(200, {}), headers: { get: (h) => (h === 'location' ? session : null) } };
      }
      return response(200, view(add(uploads.get(url), init.body)));
    }
    const [, id, action] = u.pathname.match(/\/drive\/v3\/files(?:\/([^/]+))?(\/copy)?$/) || [];
    if (!id && method === 'GET') {
      const wanted = [...u.searchParams.get('q').matchAll(/key='([^']+)' and value='([^']*)'/g)];
      const all = [...files.values()].filter((f) => wanted.every(([, k, v]) => f.appProperties[k] === v));
      const start = Number(u.searchParams.get('pageToken') || 0);
      const next = start + drive.pageSize < all.length ? String(start + drive.pageSize) : undefined;
      return response(200, { files: all.slice(start, start + drive.pageSize).map(view), nextPageToken: next });
    }
    if (!id) return response(200, view(add(JSON.parse(init.body), ''))); // dossier
    const file = files.get(id);
    if (!file) return response(404, { error: 'notFound' });
    if (method === 'DELETE') {
      files.delete(id);
      return response(204, '');
    }
    if (action) {
      if (full(sizeOf(file.content))) return quota();
      const meta = JSON.parse(init.body);
      return response(200, view(add({ name: file.name, parents: file.parents, appProperties: { ...file.appProperties, ...meta.appProperties } }, file.content)));
    }
    return response(200, file.content);
  };

  /** Fichiers d'un genre : 'nb', 'fd', 'img', 'mg'. */
  drive.of = (sn) => [...files.values()].filter((f) => f.appProperties.sn === sn);
  return drive;
};

export const fakeBlob = (text, type = 'image/png') => ({ text, type, size: text.length });

let ids = 0;
export const createDriveDevice = (drive, name, { legacy, legacyState = null, canFit } = {}) => {
  const ws = { folders: [], notebooks: [], trash: { notebooks: [], pages: [] } };
  const blobs = new Map();
  const saved = { drive: null, legacy: legacyState && JSON.stringify(legacyState) };
  const store = (slot) => ({ load: () => saved[slot] && JSON.parse(saved[slot]), save: (s) => { saved[slot] = JSON.stringify(s); } });
  const events = [];
  const dev = { name, ws, blobs, events, saved, canFit: canFit || (() => true), connected: true };
  const workspace = {
    read: () => dev.ws,
    apply: (c) => {
      dev.ws = applyChanges(dev.ws, c);
    },
    normalize: (nb) => ({ folderId: null, pinned: false, ...nb }),
    canFit: (...a) => dev.canFit(...a),
  };
  const local = {
    listImageIds: async () => [...blobs.keys()].filter((k) => k.startsWith('i:')).map((k) => k.slice(2)),
    listSourceIds: async () => [...blobs.keys()].filter((k) => k.startsWith('s:')).map((k) => k.slice(2)),
    get: async (key) => blobs.get(key) ?? null,
    put: async (key, blob) => blobs.set(key, blob),
  };
  const legacyAdapter = legacy && {
    api: legacy.api,
    images: {
      localKeys: async () => new Set(blobs.keys()),
      has: async (k) => blobs.has(k),
      upload: async () => {
        throw new Error('écriture interdite sur l’ancien serveur');
      },
      download: async (k) => {
        if (legacy.images.has(k)) blobs.set(k, legacy.images.get(k));
      },
    },
    store: store('legacy'),
  };
  dev.restart = () => {
    const client = createDriveClient({ getToken: async () => (dev.connected ? 'jeton' : null), fetchImpl: drive.fetch });
    const repo = createDriveRepo({ client, local, emit: (e) => events.push(e), now: () => drive.clock.t, newRid: () => `r${(ids += 1)}${name}` });
    dev.repo = repo;
    dev.account = createAccountSync({ repo, workspace, store: store('drive'), legacy: legacyAdapter, newId: () => `copie-${name}-${(ids += 1)}`, emit: (e) => events.push(e), now: () => drive.clock.t });
  };
  dev.restart();
  dev.sync = () => dev.account.run();
  dev.status = () => dev.events.filter((e) => e.type === 'status').pop();
  dev.add = (nb) => {
    dev.ws = { ...dev.ws, notebooks: [{ folderId: null, pinned: false, sections: [], ...nb }, ...dev.ws.notebooks] };
  };
  dev.edit = (id, patch, at) => {
    dev.ws = { ...dev.ws, notebooks: dev.ws.notebooks.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: at } : n)) };
  };
  dev.destroy = (id) => {
    dev.ws = { ...dev.ws, notebooks: dev.ws.notebooks.filter((n) => n.id !== id), trash: { ...dev.ws.trash, notebooks: dev.ws.trash.notebooks.filter((n) => n.id !== id) } };
  };
  dev.find = (id) => dev.ws.notebooks.find((n) => n.id === id) || dev.ws.trash.notebooks.find((n) => n.id === id);
  return dev;
};

