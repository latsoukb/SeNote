import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  COMM_TYPES,
  fetchAccountMessages,
  isSyncConfigured,
  markCommunicationSeen,
} from '../lib/classSync';
import { onClassChange } from '../lib/classLive';
import { useAuth } from './AuthContext';
import { userMessage } from '../lib/userMessage';

const SEEN_KEY = 'senote-seen-comms';
const ANNOUNCED_KEY = 'senote-announced-comms';
const DONE_KEY = 'senote-done-comms';

const StudentClassContext = createContext(null);

const loadSeen = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    const migrated = {};
    Object.entries(raw).forEach(([k, v]) => {
      const id = k.includes(':') ? k.split(':').pop() : k;
      if (id) migrated[id] = migrated[id] || v;
    });
    return migrated;
  } catch {
    return {};
  }
};

const saveSeen = (map) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
};

const loadAnnounced = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(ANNOUNCED_KEY) || '[]'));
  } catch {
    return new Set();
  }
};

const saveAnnounced = (set) => {
  try {
    localStorage.setItem(ANNOUNCED_KEY, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
};

const loadDone = () => {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || '{}');
  } catch {
    return {};
  }
};

const saveDone = (map) => {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
};

const seenKey = (commId) => commId;

export const StudentClassProvider = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [communications, setFromAccount] = useState([]); // du plus récent au plus ancien
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [syncError, setSyncError] = useState(null);
  const [seenMap, setSeenMap] = useState(loadSeen);
  const [doneMap, setDoneMap] = useState(loadDone);
  const seenMapRef = useRef(loadSeen());
  const announcedRef = useRef(loadAnnounced());

  useEffect(() => {
    seenMapRef.current = seenMap;
  }, [seenMap]);

  /** Annonce une seule fois ce qui n'a pas encore été vu. */
  const announce = useCallback((items) => {
    const newItems = items.filter((c) => {
      const known = seenMapRef.current[seenKey(c.id)] || c.seen || announcedRef.current.has(c.id);
      announcedRef.current.add(c.id);
      return !known;
    });
    saveAnnounced(announcedRef.current);
    if (newItems.length) {
      window.dispatchEvent(new CustomEvent('senote:new-communications', { detail: { items: newItems } }));
    }
    return newItems;
  }, []);

  const accountRef = useRef(null);
  accountRef.current = userId;
  const syncAccount = useCallback(async () => {
    if (!userId || !isSyncConfigured()) return { ok: false, newItems: [] };
    setSyncing(true);
    try {
      const items = (await fetchAccountMessages()).sort((a, b) => b.createdAt - a.createdAt);
      if (accountRef.current !== userId) return { ok: false, newItems: [] };
      const newItems = announce(items);
      setFromAccount((old) => {
        // Le contenu déjà téléchargé reste ; une liste identique ne redessine rien.
        const before = new Map(old.map((c) => [c.id, c]));
        const next = items.map((c) => (before.get(c.id)?.loaded ? { ...c, ...before.get(c.id), seen: c.seen } : c));
        return JSON.stringify(next) === JSON.stringify(old) ? old : next;
      });
      setLastSyncAt(Date.now());
      setSyncError(null);
      return { ok: true, newItems };
    } catch (err) {
      setSyncError(userMessage(err, 'Messages indisponibles'));
      return { ok: false, newItems: [] };
    } finally {
      setSyncing(false);
    }
  }, [userId, announce]);

  const syncNow = syncAccount;

  // Le compte : en direct, sinon chaque minute et au retour sur l'application.
  useEffect(() => {
    setFromAccount([]);
    if (!userId) return undefined;
    const check = () => document.visibilityState === 'visible' && syncAccount();
    syncAccount();
    const timer = setInterval(check, 60_000);
    const off = onClassChange(syncAccount);
    const onPush = ({ data }) => data?.type === 'senote-refresh' && check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    navigator.serviceWorker?.addEventListener('message', onPush);
    return () => {
      clearInterval(timer);
      off();
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      navigator.serviceWorker?.removeEventListener('message', onPush);
    };
  }, [userId, syncAccount]);

  const markSeen = useCallback(
    async (comm) => {
      if (!comm?.id) return;
      const key = seenKey(comm.id);
      if (seenMap[key]) return;
      const next = { ...seenMap, [key]: Date.now() };
      setSeenMap(next);
      saveSeen(next);
      announcedRef.current.add(comm.id);
      saveAnnounced(announcedRef.current);
      try {
        await markCommunicationSeen(comm);
      } catch {
        /* offline ok */
      }
    },
    [seenMap],
  );

  const newCount = useMemo(
    () => communications.filter((c) => !c.seen && !seenMap[seenKey(c.id)]).length,
    [communications, seenMap],
  );

  const getCommunicationById = useCallback(
    (id) => communications.find((c) => c.id === id),
    [communications],
  );

  const upsertCommunication = useCallback((comm) => {
    if (!comm?.id) return;
    setFromAccount((prev) => {
      const idx = prev.findIndex((c) => c.id === comm.id);
      const full = { ...prev[idx], ...comm, loaded: true };
      if (idx < 0) return [full, ...prev];
      const next = [...prev];
      next[idx] = full;
      return next;
    });
  }, []);

  const isCommUnread = useCallback(
    (commId) => !seenMap[seenKey(commId)] && !communications.find((c) => c.id === commId)?.seen,
    [seenMap, communications],
  );

  const isCommunicationDone = useCallback(
    (commId) => Boolean(doneMap[commId]),
    [doneMap],
  );

  const toggleCommunicationDone = useCallback((commId) => {
    if (!commId) return;
    setDoneMap((prev) => {
      const next = { ...prev };
      if (next[commId]) delete next[commId];
      else next[commId] = Date.now();
      saveDone(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      communications,
      newCount,
      syncing,
      lastSyncAt,
      syncError,
      syncConfigured: isSyncConfigured(),
      syncNow,
      markCommunicationSeen: markSeen,
      isCommUnread,
      isCommunicationDone,
      toggleCommunicationDone,
      getCommunicationById,
      upsertCommunication,
      COMM_TYPES,
    }),
    [
      communications,
      newCount,
      syncing,
      lastSyncAt,
      syncError,
      syncNow,
      markSeen,
      isCommUnread,
      isCommunicationDone,
      toggleCommunicationDone,
      getCommunicationById,
      upsertCommunication,
    ]
  );

  return (
    <StudentClassContext.Provider value={value}>{children}</StudentClassContext.Provider>
  );
};

export const useStudentClass = () => {
  const ctx = useContext(StudentClassContext);
  if (!ctx) throw new Error('useStudentClass requires StudentClassProvider');
  return ctx;
};
