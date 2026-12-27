import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import {
  COMM_TYPES,
  fetchAccountMessages,
  fetchStudentInbox,
  getDeviceCode,
  getOrCreateDeviceId,
  getStoredStudentName,
  isSyncConfigured,
  markCommunicationSeen,
  saveStoredStudentName,
} from '../lib/classSync';
import { isPublicEdition } from '../lib/edition';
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
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [displayName, setDisplayName] = useState(getStoredStudentName);
  const [enrolled, setEnrolled] = useState(false);
  const [classIds, setClassIds] = useState([]);
  const { user } = useAuth();
  const userId = user?.id || null;
  const [fromDevice, setFromDevice] = useState([]); // reçus par la tablette inscrite
  const [fromAccount, setFromAccount] = useState([]); // reçus par le compte, membre de la classe
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [syncError, setSyncError] = useState(null);
  const [seenMap, setSeenMap] = useState(loadSeen);
  const [doneMap, setDoneMap] = useState(loadDone);
  const seenMapRef = useRef(loadSeen());
  const announcedRef = useRef(loadAnnounced());
  const enrolledRef = useRef(false);

  useEffect(() => {
    seenMapRef.current = seenMap;
  }, [seenMap]);

  const setupStudent = useCallback((name) => {
    const trimmed = name.trim() || 'Élève';
    setDisplayName(trimmed);
    saveStoredStudentName(trimmed);
  }, []);

  const logoutStudent = useCallback(() => {
    setDisplayName('');
    saveStoredStudentName('');
    setFromDevice([]);
    setEnrolled(false);
    enrolledRef.current = false;
    setClassIds([]);
    announcedRef.current = new Set();
    saveAnnounced(announcedRef.current);
  }, []);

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

  const syncDevice = useCallback(async () => {
    if (isPublicEdition() || !deviceId || !isSyncConfigured()) {
      return { ok: false, newItems: [] };
    }
    setSyncing(true);
    try {
      const data = await fetchStudentInbox(deviceId);
      const nowEnrolled = Boolean(data.enrolled);
      if (nowEnrolled && !enrolledRef.current) {
        const n = (data.classIds || []).length;
        toast.success(
          n > 1 ? `Inscrit dans ${n} classes` : 'Inscrit dans la classe de ton prof',
          { description: 'Les messages arrivent dans Réception.', duration: 8000 },
        );
      }
      enrolledRef.current = nowEnrolled;
      setEnrolled(nowEnrolled);
      setClassIds(data.classIds || []);
      const items = data.communications || [];
      const newItems = announce(items);
      setFromDevice(items);
      setLastSyncAt(Date.now());
      setSyncError(null);
      return { ok: true, newItems };
    } catch (err) {
      setSyncError(userMessage(err, 'Sync impossible'));
      return { ok: false, newItems: [] };
    } finally {
      setSyncing(false);
    }
  }, [deviceId, announce]);

  const accountRef = useRef(null);
  accountRef.current = userId;
  const syncAccount = useCallback(async () => {
    if (!userId || !isSyncConfigured()) return { ok: false, newItems: [] };
    try {
      const items = await fetchAccountMessages();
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
    }
  }, [userId, announce]);

  const syncNow = useCallback(async () => {
    const results = await Promise.all([syncDevice(), syncAccount()]);
    return { ok: results.some((r) => r.ok), newItems: results.flatMap((r) => r.newItems) };
  }, [syncDevice, syncAccount]);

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

  // Reçu des deux côtés (élève connecté sur une tablette inscrite) : une seule ligne.
  const communications = useMemo(() => {
    const mine = new Set(fromAccount.map((c) => c.id));
    return [...fromAccount, ...fromDevice.filter((c) => !mine.has(c.id))].sort((a, b) => b.createdAt - a.createdAt);
  }, [fromAccount, fromDevice]);

  useEffect(() => {
    if (isPublicEdition() || !deviceId || !isSyncConfigured()) return undefined;
    syncDevice();
    const tick = () => syncDevice();
    const id = setInterval(tick, enrolled ? 15_000 : 5_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncDevice();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncDevice);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncDevice);
    };
  }, [deviceId, syncDevice, enrolled]);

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
        await markCommunicationSeen(comm, {
          deviceId,
          displayName: displayName || 'Élève',
        });
      } catch {
        /* offline ok */
      }
    },
    [deviceId, displayName, seenMap],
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
    (comm.account ? setFromAccount : setFromDevice)((prev) => {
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

  const value = useMemo(() => {
    const session = displayName
      ? { deviceId, displayName, deviceCode: getDeviceCode(deviceId), enrolled, classIds }
      : null;
    return {
      session,
      currentStudent: session,
      deviceId,
      deviceCode: getDeviceCode(deviceId),
      communications,
      newCount,
      enrolled,
      syncing,
      lastSyncAt,
      syncError,
      syncConfigured: isSyncConfigured(),
      setupStudent,
      logoutStudent,
      syncNow,
      markCommunicationSeen: markSeen,
      isCommUnread,
      isCommunicationDone,
      toggleCommunicationDone,
      getCommunicationById,
      upsertCommunication,
      COMM_TYPES,
    };
  }, [
    displayName,
    deviceId,
    enrolled,
    classIds,
    communications,
    newCount,
    syncing,
    lastSyncAt,
    syncError,
    setupStudent,
    logoutStudent,
    syncNow,
    markSeen,
    isCommUnread,
    isCommunicationDone,
    toggleCommunicationDone,
    getCommunicationById,
    upsertCommunication,
  ]);

  return (
    <StudentClassContext.Provider value={value}>{children}</StudentClassContext.Provider>
  );
};

export const useStudentClass = () => {
  const ctx = useContext(StudentClassContext);
  if (!ctx) throw new Error('useStudentClass requires StudentClassProvider');
  return ctx;
};
