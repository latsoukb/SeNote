import { supabase } from '../supabase';

/**
 * Accès aux cahiers partagés (édition publique). Toutes les écritures passent par des fonctions SQL
 * qui vérifient le rôle à chaque appel : rien n'est « de confiance » ici.
 */
const need = () => {
  if (!supabase) throw new Error('Compte indisponible');
  return supabase;
};
const call = async (fn, args) => {
  const { data, error } = await need().rpc(fn, args);
  if (error) throw error;
  return data;
};
const PAGE = 1000;

export const createCollab = ({ title, cover, meta }) => call('collab_create', { p_title: title, p_cover: cover || null, p_meta: meta || {} });
/** Envoie un lot d'éléments (500 au plus par appel). */
export const pushItems = async (notebookId, items) => {
  const out = [];
  for (let i = 0; i < items.length; i += 400) {
    const batch = items.slice(i, i + 400).map((it) => ({
      kind: it.kind,
      id: it.id,
      page_id: it.page_id || null,
      data: it.data || {},
      deleted: Boolean(it.deleted),
      ts: it.ts,
      base: it.base ?? null,
    }));
    const res = await call('collab_push', { p_notebook: notebookId, p_items: batch });
    out.push(...(res || []));
  }
  return out;
};

/** Lignes plus récentes que `since` (par pages de 1000), jusqu'à épuisement. */
export const fetchRows = async (notebookId, since = 0) => {
  const rows = [];
  let cursor = since;
  for (;;) {
    const { data, error } = await need()
      .from('collab_elements')
      .select('kind, elem_id, page_id, data, deleted, author, ts, seq')
      .eq('notebook_id', notebookId)
      .gt('seq', cursor)
      .order('seq', { ascending: true })
      .limit(PAGE);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
    cursor = Number(data[data.length - 1].seq);
  }
};
export const fetchPageRows = async (notebookId, pageIds) => {
  if (!pageIds.length) return [];
  const { data, error } = await need()
    .from('collab_elements')
    .select('kind, elem_id, page_id, data, deleted, author, ts, seq')
    .eq('notebook_id', notebookId)
    .in('page_id', pageIds)
    .limit(20000);
  if (error) throw error;
  return data;
};

export const myNotebooks = async () => (await call('collab_my_notebooks')) || [];
export const members = async (id) => (await call('collab_members_list', { p_notebook: id })) || [];
export const sentInvites = async (id) => (await call('collab_sent_invites', { p_notebook: id })) || [];
export const invite = (id, userId, role) => call('collab_invite', { p_notebook: id, p_user: userId, p_role: role });
export const myInvites = async () => (await call('collab_my_invites')) || [];
export const respondInvite = (inviteId, accept) => call('collab_respond_invite', { p_id: inviteId, p_accept: accept });
export const cancelInvite = (inviteId) => call('collab_cancel_invite', { p_id: inviteId });
export const revoke = (id, userId) => call('collab_revoke', { p_notebook: id, p_user: userId });
export const leave = (id) => call('collab_leave', { p_notebook: id });
export const endSharing = (id) => call('collab_delete', { p_notebook: id });

/* Images et PDF : bucket privé `collab-files`, un dossier par cahier. */
const BUCKET = 'collab-files';
export const uploadFile = async (notebookId, key, blob) => {
  const { error } = await need().storage.from(BUCKET).upload(`${notebookId}/${key.replace(':', '-')}`, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' });
  if (error && !/exists|Duplicate/i.test(error.message || '')) throw error;
};
export const downloadFile = async (notebookId, key) => {
  const { data, error } = await need().storage.from(BUCKET).download(`${notebookId}/${key.replace(':', '-')}`);
  if (error) throw error;
  return data;
};
export const listFiles = async (notebookId) => {
  const { data, error } = await need().storage.from(BUCKET).list(notebookId, { limit: 1000 });
  if (error) throw error;
  return new Set((data || []).map((f) => f.name));
};

export const openChannel = (name, options) => need().channel(name, options);
export const removeChannel = (ch) => need().removeChannel(ch);
export const realtimeAuth = () => need().realtime;
