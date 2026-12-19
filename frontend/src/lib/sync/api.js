import { supabase } from '../supabase';
import { SyncError } from './engine';

/** Transforme une erreur Supabase / réseau en SyncError. */
const toSyncError = (error) => {
  const msg = String(error?.message || error || '');
  if (/too_large/.test(msg)) return new SyncError('too_large', msg);
  if (/limit_reached/.test(msg)) return new SyncError('limit', msg);
  if (error?.code === '28000' || error?.status === 401 || error?.status === 403 || /JWT|not_authenticated/i.test(msg)) {
    return new SyncError('auth', msg);
  }
  if (error?.name === 'TypeError' || /fetch|network|load failed|timeout/i.test(msg) || error?.status === 0) {
    return new SyncError('network', msg);
  }
  return new SyncError('server', msg);
};

const table = (kind) => (kind === 'folders' ? 'folders' : 'notebooks');

const asRow = (r) => ({
  id: r.id,
  version: r.version,
  data: r.data,
  trashed: Boolean(r.trashed),
  trashed_at: r.trashed_at ?? null,
  client_updated: Number(r.client_updated || 0),
  deleted: Boolean(r.deleted_at),
});

/** Accès au serveur : lecture directe (RLS), écriture par les fonctions de notebooks.sql. */
export const supabaseSyncApi = {
  async list(kind, sinceMs, offset, limit) {
    try {
      const { data, error } = await supabase
        .from(table(kind))
        .select('id, version, trashed, client_updated, deleted_at, server_updated_at')
        .gte('server_updated_at', new Date(sinceMs).toISOString())
        .order('server_updated_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1);
      if (error) throw error;
      return data.map((r) => ({ ...asRow(r), server_ms: Date.parse(r.server_updated_at) || 0 }));
    } catch (e) {
      throw toSyncError(e);
    }
  },

  async get(kind, ids) {
    try {
      const { data, error } = await supabase
        .from(table(kind))
        .select('id, version, data, trashed, trashed_at, client_updated, deleted_at')
        .in('id', ids);
      if (error) throw error;
      return data.map(asRow);
    } catch (e) {
      throw toSyncError(e);
    }
  },

  async push(kind, item) {
    try {
      const { data, error } =
        kind === 'folders'
          ? await supabase.rpc('push_folder', { p_id: item.id, p_data: item.data, p_client_updated: item.clientUpdated, p_base: item.base })
          : await supabase.rpc('push_notebook', {
              p_id: item.id,
              p_data: item.data,
              p_trashed: item.trashed,
              p_trashed_at: item.trashedAt,
              p_client_updated: item.clientUpdated,
              p_base: item.base,
            });
      if (error) throw error;
      const r = Array.isArray(data) ? data[0] : data;
      return { status: r.status, version: r.version, data: r.data, trashed: Boolean(r.trashed), trashed_at: r.trashed_at, client_updated: Number(r.client_updated || 0), deleted: Boolean(r.deleted) };
    } catch (e) {
      throw toSyncError(e);
    }
  },

  async remove(kind, id, base) {
    try {
      const { data, error } = await supabase.rpc(kind === 'folders' ? 'delete_folder' : 'delete_notebook', { p_id: id, p_base: base });
      if (error) throw error;
      const r = Array.isArray(data) ? data[0] : data;
      return { status: r.status, version: r.version, data: r.data, trashed: Boolean(r.trashed), trashed_at: r.trashed_at, client_updated: Number(r.client_updated || 0), deleted: Boolean(r.deleted) };
    } catch (e) {
      throw toSyncError(e);
    }
  },
};

/** Images de pages : stockage privé, dossier = identifiant de l'utilisateur. */
const BUCKET = 'senote-images';
export const createImageStorage = (userId, local) => {
  const path = (key) => `${userId}/${key.replace(':', '-')}`;
  return {
    localKeys: async () => {
      const [imgs, srcs] = await Promise.all([local.listImageIds(), local.listSourceIds()]);
      return new Set([...imgs.map((id) => `i:${id}`), ...srcs.map((id) => `s:${id}`)]);
    },
    has: async (key) => (await local.get(key)) != null,
    upload: async (key) => {
      const blob = await local.get(key);
      if (!blob) return;
      try {
        const { error } = await supabase.storage.from(BUCKET).upload(path(key), blob, { upsert: true, contentType: blob.type || 'application/octet-stream' });
        if (error) throw error;
      } catch (e) {
        throw toSyncError(e);
      }
    },
    download: async (key) => {
      const { data, error } = await supabase.storage.from(BUCKET).download(path(key));
      if (error || !data) throw toSyncError(error || 'introuvable');
      await local.put(key, data);
    },
  };
};
