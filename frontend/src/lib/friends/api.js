import { supabase } from '../supabase';

/**
 * Accès aux amis, messages et partages (édition publique). Chaque écriture passe par une fonction SQL
 * qui vérifie tout côté serveur ; ici, aucune règle n'est « de confiance ».
 */
const BUCKET = 'shared-notebooks';
const MEDIA = 'chat-media';

const need = () => {
  if (!supabase) throw new Error('Compte indisponible');
  return supabase;
};
const call = async (fn, args) => {
  const { data, error, status } = await need().rpc(fn, args);
  // Le code HTTP n'est pas dans l'erreur : sans lui, une panne du serveur passe pour un refus.
  if (error) throw Object.assign(error, { status });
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
/** `extra` : { kind, path, w, h, seconds, reply_to } pour une photo, un vocal ou une réponse. */
export const sendMessage = async (to, body, clientId, extra = null) =>
  first(await call('send_chat', { p_to: to, p_body: body, p_client_id: clientId, ...(extra ? { p_extra: extra } : {}) }));
export const sendGroupMessage = async (group, body, clientId, extra = null) =>
  first(await call('send_group_message', { p_group: group, p_body: body, p_client_id: clientId, ...(extra ? { p_extra: extra } : {}) }));

export const uploadChatMedia = async (path, blob, contentType) => {
  const { error } = await need().storage.from(MEDIA).upload(path, blob, { contentType, upsert: false });
  // Déjà déposé avant une coupure : c'est le même fichier.
  if (error && !/exists|duplicate/i.test(error.message || '')) throw error;
};
export const downloadChatMedia = async (path) => {
  const { data, error } = await need().storage.from(MEDIA).download(path);
  if (error) throw error;
  return data;
};
const removeChatMedia = (paths) => need().storage.from(MEDIA).remove(paths);
/** Supprime mon message pour tous, avec son fichier. */
export const deleteMessage = async (id, isGroup) => {
  const path = await call('delete_chat_message', { p_id: id, p_is_group: isGroup });
  if (path) await removeChatMedia([path]).catch(() => {}); // sinon, le ménage s'en charge
};
/** Efface du stockage mes fichiers abandonnés ou trop vieux. */
export const cleanOwnMedia = async () => {
  const paths = (await call('chat_media_to_clean')) || [];
  if (paths.length) await removeChatMedia(paths);
};
export const markDelivered = () => call('mark_delivered');
export const markGroupRead = (group) => call('mark_group_read', { p_group: group });
export const searchMessages = async (query) => (await call('search_messages', { p_query: query })) || [];

export const listGroups = async () => (await call('list_groups')) || [];
export const groupMembers = async (group) => (await call('group_members', { p_group: group })) || [];
export const createGroup = (name, members) => call('create_group', { p_name: name, p_members: members });
export const addGroupMembers = (group, members) => call('add_group_members', { p_group: group, p_members: members });
export const removeGroupMember = (group, userId) => call('remove_group_member', { p_group: group, p_user: userId });
export const renameGroup = (group, name) => call('rename_group', { p_group: group, p_name: name });
export const leaveGroup = (group) => call('leave_group', { p_group: group });

export const pingPresence = (away) => call('ping_presence', { p_away: away });
export const friendsPresence = async () => (await call('friends_presence')) || [];
export const myPresenceVisible = () => call('my_presence_visible');
export const setPresenceVisible = (visible) => call('set_presence_visible', { p_visible: visible });

export const markRead = (from) => call('mark_read', { p_from: from });

/** Les 60 derniers messages avec un ami (ou les précédents, avant `before`). */
export const PAGE = 60;
const EXTRA = 'kind, media_path, media_w, media_h, media_seconds, reply_to';
export const fetchThread = async (me, targetId, { isGroup = false, before = null, limit = PAGE } = {}) => {
  let q = isGroup
    ? need().from('chat_group_messages').select(`id, group_id, sender_id, body, client_id, created_at, ${EXTRA}`).eq('group_id', targetId)
    : need()
        .from('messages')
        .select(`id, sender_id, recipient_id, body, client_id, created_at, delivered_at, read_at, ${EXTRA}`)
        .or(`and(sender_id.eq.${me},recipient_id.eq.${targetId}),and(sender_id.eq.${targetId},recipient_id.eq.${me})`);
  q = q.order('created_at', { ascending: false })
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
  const on = (channel, event, table, filter, handler) =>
    channel.on('postgres_changes', { event, schema: 'public', table, ...(filter ? { filter } : {}) }, handler);
  let channel = client.channel(`friends:${me}`, { config: { private: true } });
  channel = on(channel, 'INSERT', 'messages', `recipient_id=eq.${me}`, (p) => handlers.onMessage?.(p.new));
  // Un message reçu puis supprimé par son auteur.
  channel = on(channel, 'UPDATE', 'messages', `recipient_id=eq.${me}`, (p) => handlers.onChanged?.(p.new.sender_id, p.new));
  channel = on(channel, 'UPDATE', 'chat_group_messages', null, (p) => handlers.onChanged?.(p.new.group_id, p.new));
  // Mes propres messages : envoyés d'un autre appareil, puis distribués et lus.
  channel = on(channel, 'INSERT', 'messages', `sender_id=eq.${me}`, (p) => handlers.onOwn?.(p.new));
  channel = on(channel, 'UPDATE', 'messages', `sender_id=eq.${me}`, (p) => handlers.onOwn?.(p.new));
  channel = on(channel, 'INSERT', 'chat_group_messages', null, (p) => handlers.onGroupMessage?.(p.new));
  channel = on(channel, '*', 'chat_group_members', null, (p) => handlers.onMembers?.(p.eventType, p.new));
  channel = on(channel, '*', 'friendships', null, () => handlers.onFriends?.());
  channel = on(channel, '*', 'shares', `recipient_id=eq.${me}`, () => handlers.onShares?.());
  // 'SUBSCRIBED' à chaque (re)connexion ; tout autre état : le temps réel ne passe pas.
  channel.subscribe((status) => handlers.onStatus?.(status === 'SUBSCRIBED'));
  return () => {
    client.removeChannel(channel);
  };
};
