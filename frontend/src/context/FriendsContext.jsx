import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth, accountInfo } from './AuthContext';
import { useNotes } from './NotesContext';
import { useEntitlement } from './EntitlementContext';
import { isPublicEdition } from '../lib/edition';
import * as api from '../lib/friends/api';
import { friendlyError, mergeMessages, splitFriends, totalUnread } from '../lib/friends/logic';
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
  threads: {},
  openShare: () => {},
};
const FriendsContext = createContext(INERT);
export const useFriends = () => useContext(FriendsContext);

const REFRESH_MS = 60_000;

/**
 * Amis, messagerie et partage de cahiers (édition publique, compte connecté).
 * Le temps réel (Supabase Realtime, filtré par la RLS) prévient dès qu'un message ou une demande arrive ;
 * sans lui (hors ligne), tout se remet à jour à l'ouverture, au retour de l'app et chaque minute.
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
  const activeThread = useRef(null);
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
  const refreshAll = useCallback(
    () => Promise.all([refreshFriends(), refreshConversations(), refreshInbox(), refreshTiers()]),
    [refreshFriends, refreshConversations, refreshInbox, refreshTiers]
  );

  // Profil public (nom et photo du compte), puis première charge.
  useEffect(() => {
    if (!me) return undefined;
    let dead = false;
    (async () => {
      try {
        const info = accountInfo(user);
        const p = await api.ensureMyProfile({ name: info.name, avatarUrl: info.avatarUrl });
        if (!dead) setMyProfile(p);
      } catch {
        /* hors ligne : la page Amis réessaiera */
      }
      await refreshAll();
      if (!dead) setReady(true);
      api.cleanOwnShares().catch(() => {});
    })();
    return () => {
      dead = true;
    };
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  const onIncomingMessage = useCallback(
    (msg) => {
      setThreads((t) => (t[msg.sender_id] ? { ...t, [msg.sender_id]: mergeMessages(t[msg.sender_id], [msg]) } : t));
      if (activeThread.current === msg.sender_id && document.visibilityState === 'visible') {
        api.markRead(msg.sender_id).then(refreshConversations).catch(() => {});
      } else {
        refreshConversations();
      }
    },
    [refreshConversations]
  );

  // Temps réel + rafraîchissements de secours.
  useEffect(() => {
    if (!me) return undefined;
    let unsub = () => {};
    try {
      unsub = api.subscribeRealtime(me, {
        onMessage: onIncomingMessage,
        onFriends: () => {
          refreshFriends();
          refreshConversations();
        },
        onShares: refreshInbox,
      });
    } catch {
      /* sans temps réel : les rafraîchissements ci-dessous suffisent */
    }
    const onVisible = () => document.visibilityState === 'visible' && refreshAll();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refreshAll);
    const tick = setInterval(() => document.visibilityState === 'visible' && refreshAll(), REFRESH_MS);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refreshAll);
      clearInterval(tick);
    };
  }, [me, onIncomingMessage, refreshAll, refreshFriends, refreshConversations, refreshInbox]);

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
    async (friendId) => {
      activeThread.current = friendId;
      if (!friendId) return;
      try {
        const list = await api.fetchThread(meRef.current, friendId);
        setThreads((t) => ({ ...t, [friendId]: mergeMessages(t[friendId] || [], list) }));
        await api.markRead(friendId);
        refreshConversations();
      } catch {
        /* hors ligne : on montre ce qu'on a */
      }
    },
    [refreshConversations]
  );
  const closeThread = useCallback(() => {
    activeThread.current = null;
  }, []);
  const send = useCallback(
    async (friendId, body) => {
      const msg = await api.sendMessage(friendId, body);
      setThreads((t) => ({ ...t, [friendId]: mergeMessages(t[friendId] || [], [msg]) }));
      refreshConversations();
      return msg;
    },
    [refreshConversations]
  );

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

  const unreadMessages = totalUnread(conversations);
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
      openShare,
      sendTo,
      acceptShare,
      declineShare,
      setPhotoVisible,
      newCode,
    }),
    [ready, myProfile, friends, incoming, outgoing, people, conversations, tiers, inbox, threads, unreadMessages, pendingCount,
      refreshAll, request, respond, remove, block, openThread, closeThread, send, openShare, sendTo, acceptShare,
      declineShare, setPhotoVisible, newCode]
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
