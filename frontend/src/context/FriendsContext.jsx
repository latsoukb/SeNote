import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth, accountInfo } from './AuthContext';
import { useNotes } from './NotesContext';
import { useEntitlement } from './EntitlementContext';
import { isPublicEdition } from '../lib/edition';
import * as api from '../lib/friends/api';
import {
  applyIncoming, friendlyError, isRetryable, mergeMessages, newClientId, splitFriends, totalUnread,
} from '../lib/friends/logic';
import { dropWaiting, keepWaiting, sendWaiting } from '../lib/friends/media';
import { syncPush } from '../lib/push/push';
import ShareSheet from '../components/friends/ShareSheet';

const INERT = {
  enabled: false,
  ready: false,
  myProfile: null,
  friends: [],
  incoming: [],
  outgoing: [],
  conversations: [],
  tiers: {},
  inbox: [],
  unreadMessages: 0,
  pendingCount: 0,
  badge: 0,
  groups: [],
  members: {},
  presence: new Map(),
  threads: {},
  outbox: {},
  hasMore: {},
  openShare: () => {},
};
const FriendsContext = createContext(INERT);
export const useFriends = () => useContext(FriendsContext);

const REFRESH_MS = 60_000;
/** Temps réel coupé : on demande les messages à ce rythme, tant que l'app est à l'écran. */
const FALLBACK_MS = 4_000;
/** Demandes d'ami et cahiers reçus : relus à ce rythme même si le temps réel se tait. */
const REQUESTS_MS = 10_000;
/** « En ligne » : je me signale à ce rythme tant que l'app est à l'écran, et je relis mes amis. */
const PING_MS = 30_000;
const PRESENCE_MS = 20_000;
/** Messages en attente (réseau coupé) : nouvel essai à ce rythme. */
const RETRY_MS = 5_000;
const queueKey = (me) => `senote-outbox:${me}`;
const readQueue = (me) => {
  try {
    const list = JSON.parse(localStorage.getItem(queueKey(me)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/**
 * Amis, messagerie et partage de cahiers (édition publique, compte connecté).
 * Le temps réel (Supabase Realtime, filtré par la RLS) prévient dès qu'un message ou une demande arrive ;
 * sans lui, les messages sont redemandés toutes les quelques secondes, et tout se remet à jour à l'ouverture,
 * au retour de l'app, à la reconnexion et chaque minute.
 */
const PublicFriendsProvider = ({ children }) => {
  const { user } = useAuth();
  const me = user?.id || null;
  const { canCreateNotebook, addImportedNotebook } = useNotes();
  const { openPremium } = useEntitlement();
  const [myProfile, setMyProfile] = useState(null);
  const [rows, setRows] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [inbox, setInbox] = useState([]);
  const [tiers, setTiers] = useState({});
  const [threads, setThreads] = useState({});
  const [ready, setReady] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [queue, setQueue] = useState([]);
  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState({});
  const [presence, setPresence] = useState(() => new Map());
  const [presenceVisible, setVisibleState] = useState(true);
  const [hasMore, setHasMore] = useState({});
  const activeThread = useRef(null); // { id, isGroup }
  const queueRef = useRef([]);
  const flushing = useRef(new Set());
  const timers = useRef({});
  const meRef = useRef(me);
  meRef.current = me;

  const { friends, incoming, outgoing } = useMemo(() => splitFriends(rows), [rows]);
  const people = useMemo(() => new Map(rows.map((r) => [r.user_id, r])), [rows]);

  const guard = (fn) => async (...a) => {
    try {
      return await fn(...a);
    } catch {
      return undefined; // hors ligne ou erreur passagère : l'état précédent reste affiché
    }
  };
  const refreshFriends = useCallback(guard(async () => setRows(await api.listFriends())), []); // eslint-disable-line react-hooks/exhaustive-deps
  const refreshConversations = useCallback(guard(async () => setConversations(await api.listConversations())), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Couronnes des amis : décoratives, leur absence (hors ligne, script SQL non exécuté) ne bloque rien.
  const refreshTiers = useCallback(guard(async () => setTiers(Object.fromEntries((await api.listFriendTiers()).map((t) => [t.user_id, t.tier])))), []); // eslint-disable-line react-hooks/exhaustive-deps
  const refreshInbox = useCallback(guard(async () => meRef.current && setInbox(await api.fetchInbox(meRef.current))), []); // eslint-disable-line react-hooks/exhaustive-deps
  const refreshGroups = useCallback(guard(async () => setGroups(await api.listGroups())), []); // eslint-disable-line react-hooks/exhaustive-deps
  const refreshMembers = useCallback(guard(async (id) => { // eslint-disable-line react-hooks/exhaustive-deps
    const list = await api.groupMembers(id);
    setMembers((m) => ({ ...m, [id]: list }));
  }), []);
  const refreshPresence = useCallback(guard(async () => // eslint-disable-line react-hooks/exhaustive-deps
    setPresence(new Map((await api.friendsPresence()).map((p) => [p.user_id, p])))), []);

  /** Plusieurs événements d'un coup : un seul appel. */
  const soon = useCallback((name, fn, delay = 250) => {
    if (timers.current[name]) return;
    timers.current[name] = setTimeout(() => {
      delete timers.current[name];
      fn();
    }, delay);
  }, []);
  const deliver = useCallback(() => soon('delivered', () => api.markDelivered().catch(() => {})), [soon]);

  const refreshAll = useCallback(
    () => {
      deliver();
      return Promise.all([refreshFriends(), refreshConversations(), refreshGroups(), refreshInbox(), refreshTiers()]);
    },
    [deliver, refreshFriends, refreshConversations, refreshGroups, refreshInbox, refreshTiers]
  );

  // Profil public (nom et photo du compte), puis première charge.
  useEffect(() => {
    if (!me) return undefined;
    let dead = false;
    (async () => {
      try {
        const info = accountInfo(user);
        const name = info.name.includes('@') ? 'Utilisateur' : info.name;
        const p = await api.ensureMyProfile({ name, avatarUrl: info.avatarUrl });
        if (!dead) setMyProfile(p);
      } catch {
        /* hors ligne : la page Amis réessaiera */
      }
      await refreshAll();
      if (!dead) setReady(true);
      api.cleanOwnShares().catch(() => {});
      api.cleanOwnMedia().catch(() => {});
      syncPush().catch(() => {});
    })();
    return () => {
      dead = true;
    };
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  const addToThread = useCallback((id, list) => {
    setThreads((t) => (t[id] ? { ...t, [id]: mergeMessages(t[id], list) } : t));
  }, []);
  const isReading = (id) => activeThread.current?.id === id && document.visibilityState === 'visible';

  const onIncomingMessage = useCallback(
    (msg) => {
      addToThread(msg.sender_id, [msg]);
      deliver();
      const reading = isReading(msg.sender_id);
      setConversations((list) => applyIncoming(list, msg, reading));
      if (reading) api.markRead(msg.sender_id).then(refreshConversations).catch(() => {});
      else refreshConversations();
    },
    [addToThread, deliver, refreshConversations]
  );
  const onOwnMessage = useCallback(
    (msg) => {
      addToThread(msg.recipient_id, [msg]);
      soon('conversations', refreshConversations);
    },
    [addToThread, soon, refreshConversations]
  );
  const onGroupMessage = useCallback(
    (msg) => {
      addToThread(msg.group_id, [msg]);
      const mine = msg.sender_id === meRef.current;
      if (!mine) deliver();
      if (!mine && isReading(msg.group_id)) api.markGroupRead(msg.group_id).then(refreshGroups).catch(() => {});
      else soon('groups', refreshGroups);
    },
    [addToThread, deliver, soon, refreshGroups]
  );
  const onChanged = useCallback(
    (threadId, msg) => {
      if (msg.kind !== 'deleted') return;
      addToThread(threadId, [msg]);
      soon('conversations', refreshConversations);
      soon('groups', refreshGroups);
    },
    [addToThread, soon, refreshConversations, refreshGroups]
  );
  const onMembers = useCallback(() => {
    soon('groups', refreshGroups);
    soon('members', () => activeThread.current?.isGroup && refreshMembers(activeThread.current.id));
  }, [soon, refreshGroups, refreshMembers]);

  /** Relit la discussion ouverte : rattrape tout ce que le temps réel a pu manquer. */
  const syncThread = useCallback(
    async (id, isGroup) => {
      if (isGroup) refreshMembers(id);
      try {
        const list = await api.fetchThread(meRef.current, id, { isGroup });
        setThreads((t) => {
          const old = t[id] || [];
          // Plus d'une page arrivée pendant la coupure : on repart de la dernière, sans laisser de trou.
          const hole = list.length === api.PAGE && old.length && !old.some((m) => m.id === list[0].id);
          return { ...t, [id]: mergeMessages(hole ? [] : old, list) };
        });
        setHasMore((h) => (id in h ? h : { ...h, [id]: list.length === api.PAGE }));
        if (document.visibilityState !== 'visible') return;
        if (isGroup) {
          if (list.some((m) => m.sender_id !== meRef.current)) {
            await api.markGroupRead(id);
            refreshGroups();
          }
        } else if (list.some((m) => m.sender_id === id && !m.read_at)) {
          await api.markRead(id);
          refreshConversations();
        }
      } catch {
        /* hors ligne : on montre ce qu'on a */
      }
    },
    [refreshConversations, refreshGroups, refreshMembers]
  );
  const refreshRequests = useCallback(() => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    refreshFriends();
    refreshInbox();
  }, [refreshFriends, refreshInbox]);
  const catchUp = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    deliver();
    refreshConversations();
    refreshGroups();
    const open = activeThread.current;
    if (open) syncThread(open.id, open.isGroup);
  }, [deliver, refreshConversations, refreshGroups, syncThread]);

  /* ── File d'envoi ── */
  const updateQueue = useCallback((fn) => {
    queueRef.current = fn(queueRef.current);
    setQueue(queueRef.current);
    try {
      localStorage.setItem(queueKey(meRef.current), JSON.stringify(queueRef.current));
    } catch {
      /* stockage plein : la file vaut pour cette visite */
    }
  }, []);
  // Un à la fois par discussion, dans l'ordre. Réseau coupé : on s'arrête, le reste attend.
  const flush = useCallback(
    async (target) => {
      if (flushing.current.has(target)) return;
      flushing.current.add(target);
      try {
        for (;;) {
          const item = queueRef.current.find((q) => q.target === target && !q.failed);
          if (!item) break;
          try {
            const call = item.isGroup ? api.sendGroupMessage : api.sendMessage;
            const media = item.media ? await sendWaiting(meRef.current, item) : null;
            const extra = media || item.reply_to ? { ...media, ...(item.reply_to ? { reply_to: item.reply_to } : {}) } : null;
            const msg = await call(target, item.body, item.client_id, extra);
            if (media) dropWaiting(item.client_id);
            setThreads((t) => ({ ...t, [target]: mergeMessages(t[target] || [], [msg]) }));
            updateQueue((q) => q.filter((x) => x.client_id !== item.client_id));
            soon(item.isGroup ? 'groups' : 'conversations', item.isGroup ? refreshGroups : refreshConversations, 100);
          } catch (err) {
            if (isRetryable(err)) break;
            updateQueue((q) => q.map((x) => (x.client_id === item.client_id ? { ...x, failed: true } : x)));
            toast.error('Message non envoyé', { description: friendlyError(err) });
          }
        }
      } finally {
        flushing.current.delete(target);
      }
    },
    [updateQueue, soon, refreshGroups, refreshConversations]
  );
  const flushAll = useCallback(() => {
    new Set(queueRef.current.filter((q) => !q.failed).map((q) => q.target)).forEach(flush);
  }, [flush]);

  useEffect(() => {
    if (!me) return undefined;
    queueRef.current = readQueue(me);
    setQueue(queueRef.current);
    flushAll();
    const retry = setInterval(() => navigator.onLine && flushAll(), RETRY_MS);
    window.addEventListener('online', flushAll);
    return () => {
      clearInterval(retry);
      window.removeEventListener('online', flushAll);
    };
  }, [me, flushAll]);

  /* ── En ligne ── */
  useEffect(() => {
    if (!me) return undefined;
    const visible = () => document.visibilityState === 'visible';
    const here = () => visible() && api.pingPresence(false).catch(() => {});
    const look = () => visible() && refreshPresence();
    const change = () => {
      if (visible()) {
        here();
        look();
      } else api.pingPresence(true).catch(() => {});
    };
    api.myPresenceVisible().then((v) => setVisibleState(v !== false)).catch(() => {});
    here();
    look();
    const ping = setInterval(here, PING_MS);
    const read = setInterval(look, PRESENCE_MS);
    document.addEventListener('visibilitychange', change);
    return () => {
      clearInterval(ping);
      clearInterval(read);
      document.removeEventListener('visibilitychange', change);
    };
  }, [me, refreshPresence]);

  // Temps réel + rafraîchissements de secours.
  useEffect(() => {
    if (!me) return undefined;
    let unsub = () => {};
    let live = false;
    try {
      unsub = api.subscribeRealtime(me, {
        onMessage: onIncomingMessage,
        onOwn: onOwnMessage,
        onGroupMessage,
        onChanged,
        onMembers,
        onFriends: () => {
          refreshFriends();
          refreshConversations();
        },
        onShares: refreshInbox,
        onStatus: (ok) => {
          live = ok;
          if (ok) {
            catchUp(); // ce qui est arrivé pendant la coupure
            refreshRequests();
          }
        },
      });
    } catch {
      /* sans temps réel : les rafraîchissements ci-dessous suffisent */
    }
    const resume = () => {
      if (document.visibilityState !== 'visible') return;
      refreshAll();
      const open = activeThread.current;
      if (open) syncThread(open.id, open.isGroup);
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    // Une notification vient d'arriver : on relit sans attendre.
    const onPush = ({ data }) => data?.type === 'senote-refresh' && resume();
    navigator.serviceWorker?.addEventListener('message', onPush);
    navigator.serviceWorker?.startMessages?.();
    const requests = setInterval(refreshRequests, REQUESTS_MS);
    const tick = setInterval(() => document.visibilityState === 'visible' && refreshAll(), REFRESH_MS);
    const fallback = setInterval(() => !live && navigator.onLine && catchUp(), FALLBACK_MS);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      navigator.serviceWorker?.removeEventListener('message', onPush);
      clearInterval(requests);
      clearInterval(tick);
      clearInterval(fallback);
    };
  }, [me, onIncomingMessage, onOwnMessage, onGroupMessage, onChanged, onMembers, refreshAll, refreshFriends, refreshConversations, refreshInbox, catchUp, syncThread, refreshRequests]);

  /* ── Amis ── */
  const request = useCallback(
    async (userId) => {
      const status = await api.sendRequest(userId);
      await refreshFriends();
      return status;
    },
    [refreshFriends]
  );
  const respond = useCallback(
    async (friendshipId, accept) => {
      await api.respondRequest(friendshipId, accept);
      await Promise.all([refreshFriends(), refreshConversations()]);
    },
    [refreshFriends, refreshConversations]
  );
  const remove = useCallback(
    async (userId) => {
      await api.removeFriend(userId);
      setThreads((t) => {
        const { [userId]: _gone, ...rest } = t;
        return rest;
      });
      await Promise.all([refreshFriends(), refreshConversations()]);
    },
    [refreshFriends, refreshConversations]
  );
  const block = useCallback(
    async (userId) => {
      await api.blockUser(userId);
      setThreads((t) => {
        const { [userId]: _gone, ...rest } = t;
        return rest;
      });
      await Promise.all([refreshFriends(), refreshConversations()]);
    },
    [refreshFriends, refreshConversations]
  );

  /* ── Messages ── */
  const openThread = useCallback(
    (id, isGroup = false) => {
      activeThread.current = { id, isGroup };
      syncThread(id, isGroup);
    },
    [syncThread]
  );
  const closeThread = useCallback(() => {
    activeThread.current = null;
  }, []);
  /** La page de messages précédente. Renvoie la liste reçue. */
  const loadOlder = useCallback(async (id, isGroup, before) => {
    const list = await api.fetchThread(meRef.current, id, { isGroup, before });
    setThreads((t) => ({ ...t, [id]: mergeMessages(t[id] || [], list) }));
    setHasMore((h) => ({ ...h, [id]: list.length === api.PAGE }));
    return list;
  }, []);
  // Le message s'affiche tout de suite ; il part dès que possible, même après un rechargement.
  const send = useCallback(
    async (target, body, isGroup = false, { media = null, blob = null, replyTo = null } = {}) => {
      const client_id = newClientId();
      if (blob) await keepWaiting(client_id, blob);
      updateQueue((q) => [...q, { client_id, target, isGroup, body, media, reply_to: replyTo, created_at: new Date().toISOString() }]);
      flush(target);
    },
    [updateQueue, flush]
  );
  const retry = useCallback(
    (clientId) => {
      updateQueue((q) => q.map((x) => (x.client_id === clientId ? { ...x, failed: false } : x)));
      flushAll();
    },
    [updateQueue, flushAll]
  );
  const discard = useCallback((clientId) => {
    updateQueue((q) => q.filter((x) => x.client_id !== clientId));
    dropWaiting(clientId);
  }, [updateQueue]);
  /** Supprime mon message pour tous. */
  const removeMessage = useCallback(async (threadId, message, isGroup) => {
    await api.deleteMessage(message.id, isGroup);
    onChanged(threadId, { ...message, kind: 'deleted', body: 'Message supprimé', media_path: null, reply_to: null });
  }, [onChanged]);

  const outbox = useMemo(() => {
    const byTarget = {};
    queue.forEach((q) => {
      if (threads[q.target]?.some((m) => m.client_id === q.client_id && m.sender_id === me)) return; // déjà revenu du serveur
      (byTarget[q.target] ||= []).push({
        id: q.client_id, client_id: q.client_id, sender_id: me, body: q.body, created_at: q.created_at,
        kind: q.media?.kind || 'text', media_w: q.media?.w, media_h: q.media?.h, media_seconds: q.media?.seconds, reply_to: q.reply_to || null,
        pending: !q.failed, failed: q.failed,
      });
    });
    return byTarget;
  }, [queue, threads, me]);

  /* ── Groupes ── */
  const createGroup = useCallback(async (name, ids) => {
    const id = await api.createGroup(name, ids);
    await refreshGroups();
    return id;
  }, [refreshGroups]);
  const groupAction = useCallback(
    async (fn, id) => {
      await fn();
      await Promise.all([refreshGroups(), refreshMembers(id)]);
    },
    [refreshGroups, refreshMembers]
  );
  const addMembers = useCallback((id, ids) => groupAction(() => api.addGroupMembers(id, ids), id), [groupAction]);
  const removeMember = useCallback((id, userId) => groupAction(() => api.removeGroupMember(id, userId), id), [groupAction]);
  const renameGroup = useCallback((id, name) => groupAction(() => api.renameGroup(id, name), id), [groupAction]);
  const leaveGroup = useCallback(async (id) => {
    await api.leaveGroup(id);
    updateQueue((q) => q.filter((x) => x.target !== id));
    await refreshGroups();
  }, [refreshGroups, updateQueue]);
  const setPresenceVisible = useCallback(async (visible) => {
    await api.setPresenceVisible(visible);
    setVisibleState(visible);
    if (visible) refreshPresence();
    else setPresence(new Map());
  }, [refreshPresence]);

  /* ── Partage ── */
  const openShare = useCallback((target) => setShareTarget(target), []);
  const sendTo = useCallback(async (friendId, list) => {
    const { notebookToSenoteBlob } = await import('../lib/senoteTransfer');
    let missing = 0;
    for (const nb of list) {
      const out = await notebookToSenoteBlob(nb);
      missing += out.missing;
      const pages = (nb.sections || []).reduce((n, s) => n + (s.pages?.length || 0), 0);
      await api.uploadShare({ to: friendId, title: nb.title || 'Cahier', pages, blob: out.blob });
    }
    return { missing };
  }, []);

  const acceptShare = useCallback(
    async (share) => {
      if (!canCreateNotebook) {
        openPremium('limit');
        return false;
      }
      try {
        const blob = await api.downloadShare(share.file_path);
        const { readSenoteForImport } = await import('../lib/senoteTransfer');
        const { notebook } = await readSenoteForImport(blob);
        const nb = addImportedNotebook(notebook);
        if (!nb) return false;
        await api.respondShare(share.id, true);
        api.removeShareFile(share.file_path);
        await refreshInbox();
        toast.success('Cahier ajouté à ta bibliothèque', { description: notebook.title });
        return nb;
      } catch (err) {
        toast.error('Cahier non ajouté', {
          description: err?.name === 'SenoteFileError' ? err.message : friendlyError(err, 'Le fichier n’a pas pu être récupéré. Réessaie.'),
        });
        return false;
      }
    },
    [addImportedNotebook, canCreateNotebook, openPremium, refreshInbox]
  );
  const declineShare = useCallback(
    async (share) => {
      try {
        await api.respondShare(share.id, false);
        api.removeShareFile(share.file_path);
        await refreshInbox();
      } catch (err) {
        toast.error('Impossible de refuser', { description: friendlyError(err) });
      }
    },
    [refreshInbox]
  );

  const setPhotoVisible = useCallback(async (visible) => {
    await api.setAvatarVisible(visible);
    setMyProfile((p) => (p ? { ...p, show_avatar: visible } : p));
  }, []);
  const newCode = useCallback(async () => {
    const code = await api.regenerateFriendCode();
    setMyProfile((p) => (p ? { ...p, friend_code: code } : p));
    return code;
  }, []);

  const unreadMessages = totalUnread(conversations) + totalUnread(groups);
  const pendingCount = incoming.length + inbox.length;
  const value = useMemo(
    () => ({
      enabled: true,
      ready,
      myProfile,
      friends,
      incoming,
      outgoing,
      people,
      conversations,
      tiers,
      inbox,
      threads,
      outbox,
      unreadMessages,
      pendingCount,
      badge: unreadMessages + pendingCount,
      refreshAll,
      request,
      respond,
      remove,
      block,
      report: api.reportUser,
      openThread,
      closeThread,
      send,
      retry,
      discard,
      removeMessage,
      loadOlder,
      hasMore,
      groups,
      members,
      presence,
      presenceVisible,
      setPresenceVisible,
      createGroup,
      addMembers,
      removeMember,
      renameGroup,
      leaveGroup,
      openShare,
      sendTo,
      acceptShare,
      declineShare,
      setPhotoVisible,
      newCode,
    }),
    [ready, myProfile, friends, incoming, outgoing, people, conversations, tiers, inbox, threads, outbox, unreadMessages, pendingCount,
      refreshAll, request, respond, remove, block, openThread, closeThread, send, retry, discard, removeMessage, loadOlder, hasMore, groups,
      members, presence, presenceVisible, setPresenceVisible, createGroup, addMembers, removeMember, renameGroup, leaveGroup,
      openShare, sendTo, acceptShare, declineShare, setPhotoVisible, newCode]
  );

  return (
    <FriendsContext.Provider value={value}>
      {children}
      <ShareSheet target={shareTarget} onClose={() => setShareTarget(null)} />
    </FriendsContext.Provider>
  );
};

/** Inerte en édition école : aucun appel, aucun écran. */
export const FriendsProvider = ({ children }) =>
  isPublicEdition() ? <PublicFriendsProvider>{children}</PublicFriendsProvider> : children;
