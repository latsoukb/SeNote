import { supabase } from '../supabase';

/**
 * Accès aux amis, messages et partages (édition publique). Chaque écriture passe par une fonction SQL
 * qui vérifie tout côté serveur ; ici, aucune règle n'est « de confiance ».
 */
const BUCKET = 'shared-notebooks';

const need = () => {
  if (!supabase) throw new Error('Compte indisponible');
  return supabase;
};
const call = async (fn, args) => {
  const { data, error } = await need().rpc(fn, args);
  if (error) throw error;
  return data;
};
const first = (data) => (Array.isArray(data) ? data[0] : data) ?? null;

export const ensureMyProfile = async ({ name, avatarUrl, showAvatar = null }) =>
  first(await call('ensure_my_profile', { p_name: name, p_avatar: avatarUrl || null, p_show_avatar: showAvatar }));
export const setAvatarVisible = (visible) => call('set_avatar_visible', { p_visible: visible });
export const regenerateFriendCode = () => call('regenerate_friend_code');

export const findUser = async (query) => first(await call('find_user', { p_query: query }));
export const listFriends = async () => (await call('list_friends')) || [];
export const sendRequest = (userId) => call('send_request', { p_target: userId });
export const respondRequest = (id, accept) => call('respond_request', { p_id: id, p_accept: accept });
export const removeFriend = (userId) => call('remove_friend', { p_user: userId });
export const blockUser = (userId) => call('block_user', { p_user: userId });
export const unblockUser = (userId) => call('unblock_user', { p_user: userId });
export const reportUser = (userId, reason) => call('report_user', { p_user: userId, p_reason: reason });
export const listBlocked = async () => (await call('list_blocked')) || [];

export const savePushSubscription = (endpoint, p256dh, auth) =>
  call('save_push_subscription', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
export const planningSync = (endpoint, items) => call('planning_sync', { p_endpoint: endpoint, p_items: items });
export const removePushSubscription = (endpoint) => call('remove_push_subscription', { p_endpoint: endpoint });

export const listConversations = async () => (await call('list_conversations')) || [];
/** Offre Premium de mes amis (et la mienne), pour les couronnes : [{ user_id, tier }]. */
export const listFriendTiers = async () => (await call('friend_tiers')) || [];
export const sendMessage = async (to, body) => first(await call('send_message', { p_to: to, p_body: body }));
export const markRead = (from) => call('mark_read', { p_from: from });

/** Les 60 derniers messages avec un ami (ou les précédents, avant `before`). */
export const fetchThread = async (me, friendId, { before = null, limit = 60 } = {}) => {
  let q = need()
    .from('messages')
    .select('id, sender_id, recipient_id, body, created_at, read_at')
    .or(`and(sender_id.eq.${me},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${me})`)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).reverse();
};

/** Partages reçus, à traiter. */
export const fetchInbox = async (me) => {
  const { data, error } = await need()
    .from('shares')
    .select('id, sender_id, title, pages, size_bytes, file_path, created_at, expires_at')
    .eq('recipient_id', me)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

/** Dépose un fichier .senote chez un ami : réservation, dépôt, puis « prêt ». */
export const uploadShare = async ({ to, title, pages, blob }) => {
  const share = first(await call('send_share', { p_to: to, p_title: title, p_pages: pages, p_size: blob.size }));
  const { error } = await need().storage.from(BUCKET).upload(share.file_path, blob, {
    contentType: 'application/zip',
    upsert: false,
  });
  if (error) {
    // Le partage réservé n'a pas de fichier : il disparaîtra au nettoyage de l'expéditeur.
    throw error;
  }
  await call('mark_share_ready', { p_id: share.id });
  return share;
};

export const downloadShare = async (filePath) => {
  const { data, error } = await need().storage.from(BUCKET).download(filePath);
  if (error) throw error;
  return data;
};
export const respondShare = (id, accept) => call('respond_share', { p_id: id, p_accept: accept });
export const removeShareFile = async (filePath) => {
  try {
    await need().storage.from(BUCKET).remove([filePath]);
  } catch {
    /* le nettoyage de l'expéditeur finira le travail */
  }
};

/** Supprime du stockage les fichiers de l'expéditeur déjà traités ou périmés. */
export const cleanOwnShares = async () => {
  const rows = (await call('shares_to_clean')) || [];
  if (!rows.length) return 0;
  const { error } = await need().storage.from(BUCKET).remove(rows.map((r) => r.file_path));
  if (error) return 0;
  await call('mark_shares_cleaned', { p_ids: rows.map((r) => r.id) });
  return rows.length;
};

/** Abonnement temps réel. Renvoie une fonction pour se désabonner. */
export const subscribeRealtime = (me, handlers) => {
  const client = need();
  const channel = client
    .channel(`friends:${me}`, { config: { private: true } })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${me}` }, (p) =>
      handlers.onMessage?.(p.new)
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => handlers.onFriends?.())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shares', filter: `recipient_id=eq.${me}` }, () => handlers.onShares?.())
    // 'SUBSCRIBED' à chaque (re)connexion ; tout autre état : le temps réel ne passe pas.
    .subscribe((status) => handlers.onStatus?.(status === 'SUBSCRIBED'));
  return () => {
    client.removeChannel(channel);
  };
};
