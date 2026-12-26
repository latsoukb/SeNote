/** Faux serveur et faux appareils pour tester le moteur de synchronisation (même logique que notebooks.sql). */
import { SyncError, createSyncEngine } from './engine';
import { applyChanges } from './workspaceChanges';

export const createServer = () => {
  const tables = { notebooks: new Map(), folders: new Map() };
  const images = new Map();
  let clock = 1_000_000;
  const server = { online: true, gets: 0, tables, images, pushes: 0 };
  const guard = () => {
    if (!server.online) throw new SyncError('network', 'Failed to fetch');
  };
  const shape = (r, status = 'ok') => ({ status, version: r.version, data: r.data, trashed: r.trashed, trashed_at: r.trashed_at, client_updated: r.client_updated, deleted: Boolean(r.deleted_at) });
  server.api = {
    async list(kind, since, offset, limit) {
      guard();
      return [...tables[kind].values()]
        .filter((r) => r.server_ms >= since)
        .sort((a, b) => a.server_ms - b.server_ms || a.id.localeCompare(b.id))
        .slice(offset, offset + limit)
        .map((r) => ({ id: r.id, version: r.version, trashed: r.trashed, client_updated: r.client_updated, deleted: Boolean(r.deleted_at), server_ms: r.server_ms }));
    },
    async get(kind, ids) {
      guard();
      server.gets += ids.length;
      return ids.map((id) => tables[kind].get(id)).filter(Boolean).map((r) => ({ ...shape(r), id: r.id }));
    },
    async push(kind, item) {
      guard();
      server.pushes += 1;
      const t = tables[kind];
      const r = t.get(item.id);
      clock += 10;
      if (!r) {
        const row = { id: item.id, data: JSON.parse(JSON.stringify(item.data)), trashed: Boolean(item.trashed), trashed_at: item.trashedAt ?? null, client_updated: item.clientUpdated, version: 1, deleted_at: null, server_ms: clock };
        t.set(item.id, row);
        return shape(row);
      }
      if (r.version !== item.base) return shape(r, 'conflict');
      Object.assign(r, { data: JSON.parse(JSON.stringify(item.data)), trashed: Boolean(item.trashed), trashed_at: item.trashedAt ?? null, client_updated: item.clientUpdated, version: r.version + 1, deleted_at: null, server_ms: clock });
      return shape(r);
    },
    async remove(kind, id, base) {
      guard();
      const r = tables[kind].get(id);
      clock += 10;
      if (!r) return { status: 'ok', version: 0, data: null, trashed: false, trashed_at: null, client_updated: 0, deleted: true };
      if (r.version !== base) return shape(r, 'conflict');
      Object.assign(r, { data: null, trashed: false, trashed_at: null, version: r.version + 1, deleted_at: clock, server_ms: clock });
      return shape(r);
    },
  };
  return server;
};

let ids = 0;
export const createDevice = (server, name, opts = {}) => {
  const ws = { folders: [], notebooks: [], trash: { notebooks: [], pages: [] } };
  const localImages = new Map();
  let saved = null;
  const events = [];
  const dev = {
    name,
    ws,
    events,
    localImages,
    canFit: opts.canFit || (() => true),
    clock: opts.clock || { t: 5000 },
  };
  const workspace = {
    read: () => dev.ws,
    apply: (c) => {
      dev.ws = applyChanges(dev.ws, c);
    },
    normalize: (nb) => ({ folderId: null, pinned: false, ...nb }),
    canFit: (...a) => dev.canFit(...a),
    wasPurged: opts.wasPurged,
  };
  const images = {
    localKeys: async () => new Set(localImages.keys()),
    has: async (key) => localImages.has(key),
    upload: async (key) => {
      if (!server.online) throw new SyncError('network', 'offline');
      server.images.set(key, localImages.get(key));
    },
    download: async (key) => {
      if (!server.online) throw new SyncError('network', 'offline');
      if (server.images.has(key)) localImages.set(key, server.images.get(key));
    },
  };
  dev.engine = createSyncEngine({
    api: server.api,
    workspace,
    images,
    store: { load: () => saved && JSON.parse(saved), save: (s) => { saved = JSON.stringify(s); } },
    now: () => dev.clock.t,
    newId: () => `copy-${name}-${(ids += 1)}`,
    emit: (e) => events.push(e),
  });
  dev.restart = () => {
    // redémarrage : l'état de synchro est relu depuis le stockage
    dev.engine = createSyncEngine({ api: server.api, workspace, images, store: { load: () => saved && JSON.parse(saved), save: (s) => { saved = JSON.stringify(s); } }, now: () => dev.clock.t, newId: () => `copy-${name}-${(ids += 1)}`, emit: (e) => events.push(e) });
  };
  dev.sync = () => dev.engine.run();
  dev.add = (nb) => {
    dev.ws = { ...dev.ws, notebooks: [{ folderId: null, pinned: false, sections: [], ...nb }, ...dev.ws.notebooks] };
  };
  dev.edit = (id, patch, at) => {
    dev.ws = { ...dev.ws, notebooks: dev.ws.notebooks.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: at } : n)) };
  };
  dev.find = (id) => dev.ws.notebooks.find((n) => n.id === id) || dev.ws.trash.notebooks.find((n) => n.id === id);
  return dev;
};
