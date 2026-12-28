import { versionImageRefs } from '../lib/versions';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { createAccountSync } from '../lib/drive/accountSync';
import {
  DRIVE_CHANGED_EVENT,
  NATIVE_DRIVE_REDIRECT,
  connectDrive,
  createTokenSource,
  disconnectDrive,
  driveAccount,
  driveStorageKey,
  finishConnect,
  isDriveConnected,
  markPrompted,
  takeDriveReturn,
} from '../lib/drive/auth';
import { createDriveClient } from '../lib/drive/client';
import { createDriveRepo } from '../lib/drive/repo';
import { createDriveMirror } from '../lib/drive/mirror';
import { scopedKey } from '../lib/accountScope';
import { refuseDuringSchool } from '../lib/kioskLock';
import { isNativeApp } from '../lib/platform';
import { isPenSessionActive } from '../lib/pointerInput';
import { supabase } from '../lib/supabase';
import { createImageStorage, supabaseSyncApi } from '../lib/sync/api';
import { captureAccountData, createDriveStore, createLegacyStore, localImages } from '../lib/sync/localAdapters';
import { useAuth } from './AuthContext';
import { useNotes } from './NotesContext';
import { userMessage } from '../lib/userMessage';
import { syncAlert, waitingSince } from '../lib/sync/alerts';
import { quotaInfo } from '../lib/drive/quota';

const INERT = {
  enabled: false,
  connected: false,
  status: 'off',
  pending: 0,
  lastSyncAt: 0,
  quota: null,
  showPrompt: false,
  syncNow: async () => {},
  eraseThisDevice: async () => ({ ok: false }),
};

const SyncContext = createContext(INERT);

const newId = () => `nb-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const DEBOUNCE_MS = 3000;
const INTERVAL_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const QUOTA_EVERY_MS = 60_000;

const LATER = 'Tes cahiers restent sur cet appareil. Tu peux connecter Drive quand tu veux dans Réglages → Compte.';

const notify = (evt) => {
  if (evt.type === 'conflict') {
    toast(`« ${evt.title} » a été modifié sur deux appareils`, {
      description: `La version la plus récente est gardée. L’autre est conservée dans « ${evt.copyTitle} ».`,
      duration: 10000,
    });
  } else if (evt.type === 'folderConflict') {
    toast(`Le dossier « ${evt.name} » a été modifié sur un autre appareil`, { description: 'La version la plus récente est gardée.' });
  } else if (evt.type === 'removed') {
    toast(evt.count > 1 ? `${evt.count} cahiers supprimés depuis un autre appareil` : 'Un cahier a été supprimé depuis un autre appareil');
  } else if (evt.type === 'safeguard') {
    toast('Des cahiers manquaient sur cet appareil', { description: 'Ils ont été restaurés depuis ton Drive.', duration: 10000 });
  } else if (evt.type === 'migrated') {
    toast.success(evt.count > 1 ? `${evt.count} cahiers sont maintenant sur ton Drive` : 'Ton cahier est maintenant sur ton Drive', {
      description: 'La copie dans Drive a été vérifiée.',
      duration: 8000,
    });
  } else if (evt.type === 'blocked') {
    toast.error(evt.count > 1 ? `${evt.count} cahiers n’ont pas pu être téléchargés` : 'Un cahier n’a pas pu être téléchargé', {
      id: 'senote-sync-blocked',
      description: 'Cet appareil manque de place. Supprime des PDF ou des cahiers, puis réessaie.',
      duration: 10000,
    });
  } else if (evt.type === 'needsScope') {
    toast('Reconnecte Google Drive', {
      id: 'senote-drive-scope',
      description: 'SeNote range maintenant ses fichiers techniques hors de vue et a besoin de ton accord : Réglages → Compte. Tes cahiers restent sur cet appareil en attendant.',
      duration: 10000,
    });
  } else if (evt.type === 'skipped') {
    toast.error(`« ${evt.title || 'Un cahier'} » n’est pas sauvegardé`, {
      description: 'Il est trop volumineux. Il reste sur cet appareil.',
      duration: 10000,
    });
  }
};

/** Cahiers sur le Google Drive de l'utilisateur ; Supabase n'est plus que lu, pour la migration. */
const MIRROR_QUIET_MS = 20_000;

const AccountSyncProvider = ({ children }) => {
  const { user, signOut } = useAuth();
  const { notebooks, folders, trash, syncBridge, syncReady } = useNotes();
  const [drive, setDrive] = useState(driveAccount);
  const [view, setView] = useState({ status: 'idle', pending: 0, lastSyncAt: 0, error: null });
  const [quota, setQuota] = useState(null);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [connecting, setConnecting] = useState(false);
  const debounceRef = useRef(null);
  const quotaAtRef = useRef(0);
  const tidyRef = useRef(null);
  const scopeToldRef = useRef(false);
  const userId = user?.id;
  const connected = isDriveConnected(drive);

  useEffect(() => {
    const refresh = () => setDrive(driveAccount());
    window.addEventListener(DRIVE_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(DRIVE_CHANGED_EVENT, refresh);
  }, []);

  // Une synchronisation par compte et par autorisation Drive (on peut reconnecter un autre compte Google).
  const session = useMemo(() => {
    if (!userId) return null;
    const stop = { done: false };
    const tokens = createTokenSource(driveStorageKey());
    const client = createDriveClient({ getToken: async (force) => (stop.done ? null : tokens(force)) });
    const emit = (evt) => {
      if (stop.done) return;
      if (evt.type === 'status') setView({ status: evt.status, pending: evt.pending, lastSyncAt: evt.lastSyncAt, error: evt.error || null });
      else if (evt.type === 'mirrorPending') {
        // Un cahier vient d'être écrit : son PDF sera refait après la pause.
        clearTimeout(tidyRef.current);
        tidyRef.current = setTimeout(() => !stop.done && account.run(), MIRROR_QUIET_MS + 5000);
      } else if (evt.type !== 'needsScope' || !scopeToldRef.current) {
        if (evt.type === 'needsScope') scopeToldRef.current = true;
        notify(evt);
      }
    };
    const mirrorKey = () => scopedKey('senote-drive-mirror');
    const mirror = createDriveMirror({
      client,
      rootId: () => repo.visibleRoot(),
      render: async (nb) => (await import('../lib/exportNotebookPdf')).notebookToPdfBlob(nb),
      store: {
        load: () => JSON.parse(localStorage.getItem(mirrorKey()) || 'null'),
        save: (s) => localStorage.setItem(mirrorKey(), JSON.stringify(s)),
      },
      quietMs: MIRROR_QUIET_MS,
    });
    const repo = createDriveRepo({ client, local: localImages, emit });
    const account = createAccountSync({
      repo,
      workspace: syncBridge,
      mirror,
      store: createDriveStore(),
      legacy: { api: supabaseSyncApi, images: createImageStorage(userId, localImages), store: createLegacyStore() },
      newId,
      keepImages: async () => {
        const { images, sources } = await versionImageRefs();
        return [...images.map((ref) => `i:${ref.slice(4)}`), ...sources.map((id) => `s:${id}`)];
      },
      emit,
    });
    return { stop, repo, account };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, syncBridge, drive.refreshToken]);

  useEffect(() => {
    if (!session) return undefined;
    session.stop.done = false;
    return () => {
      session.stop.done = true;
    };
  }, [session]);

  const refreshQuota = useCallback(async () => {
    if (!session || Date.now() - quotaAtRef.current < QUOTA_EVERY_MS) return;
    quotaAtRef.current = Date.now();
    try {
      const info = await session.repo.about();
      if (!session.stop.done) setQuota(info);
    } catch {
      quotaAtRef.current = 0;
    }
  }, [session]);

  const syncNow = useCallback(async () => {
    if (!session || !connected) return;
    if (navigator.onLine === false) {
      // Rien ne part, mais ce qui attend est compté : l'alerte de retard doit venir même sans jamais revoir Internet.
      const pending = session.account.pending();
      setView((v) => ({ ...v, status: 'offline', error: 'network', pending }));
      return;
    }
    await session.account.run();
    await refreshQuota();
  }, [session, connected, refreshQuota]);

  const connect = useCallback(async () => {
    if (!userId || (await refuseDuringSchool('Google Drive se connecte dans le navigateur'))) return;
    setConnecting(true);
    markPrompted();
    try {
      await connectDrive({ userId, email: user?.email });
    } catch (e) {
      toast.error('Google Drive n’est pas connecté', {
        description: e.kind === 'network' ? 'Tu es hors ligne. Réessaie avec Internet.' : userMessage(e),
        duration: 8000,
      });
    } finally {
      setConnecting(false);
    }
  }, [userId, user?.email]);

  const dismissPrompt = useCallback(() => {
    if (driveAccount().prompted) return; // la feuille se ferme aussi après « Connecter »
    markPrompted();
    toast('Drive non connecté', { description: LATER, duration: 8000 });
  }, []);

  const disconnect = useCallback(() => {
    disconnectDrive();
    setQuota(null);
    toast('Drive déconnecté de cet appareil', { description: 'Tes fichiers restent dans ton Drive, et tes cahiers ici.' });
  }, []);

  // Retour de l'écran Google (web : dans l'adresse ; Android : lien profond).
  useEffect(() => {
    if (!userId) return undefined;
    const finish = async (params) => {
      try {
        const result = await finishConnect(params, userId);
        if (result === 'connected') toast.success('Google Drive connecté');
        else if (result === 'refused') toast('Accès à Drive refusé', { description: LATER, duration: 10000 });
      } catch (e) {
        toast.error('Connexion à Drive impossible', { description: 'Réessaie dans Réglages → Compte.' });
        console.warn('Autorisation Drive', e);
      }
    };
    const returned = takeDriveReturn();
    if (returned) finish(returned);
    if (!isNativeApp()) return undefined;
    let listener;
    let gone = false;
    (async () => {
      const { App } = await import('@capacitor/app');
      const added = await App.addListener('appUrlOpen', async ({ url }) => {
        if (!url?.startsWith(NATIVE_DRIVE_REDIRECT)) return;
        const { Browser } = await import('@capacitor/browser');
        await Browser.close().catch(() => {});
        finish(new URLSearchParams(url.split('?')[1] || ''));
      });
      if (gone) added.remove();
      else listener = added;
    })();
    return () => {
      gone = true;
      listener?.remove();
    };
  }, [userId]);

  // Lancement : dès que les cahiers de l'appareil sont prêts, et à chaque (re)connexion de Drive.
  useEffect(() => {
    if (!session || !syncReady) return;
    quotaAtRef.current = 0;
    if (connected) syncNow();
    else if (navigator.onLine !== false) session.account.importOnly().catch((e) => console.warn('Ancien serveur illisible', e));
  }, [session, syncReady, connected, syncNow]);

  // Une modification (ou un cahier fermé) : l'envoi part après une courte pause.
  useEffect(() => {
    if (!session || !syncReady || !connected) return undefined;
    const pending = session.account.pending();
    setView((v) => (v.pending === pending ? v : { ...v, pending }));
    if (!pending) return undefined;
    clearTimeout(debounceRef.current);
    const run = () => {
      // Pas d'envoi au milieu d'un trait.
      if (isPenSessionActive()) debounceRef.current = setTimeout(run, 500);
      else syncNow();
    };
    debounceRef.current = setTimeout(run, DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
  }, [session, syncReady, connected, notebooks, folders, trash, syncNow]);

  // Drive plein ou envoi en retard : prévenu une fois par jour.
  useEffect(() => {
    if (!userId || !syncReady) return;
    const key = scopedKey('senote-sync-alert');
    try {
      const memory = JSON.parse(localStorage.getItem(key) || '{}');
      const next = { since: waitingSince(view, memory.since), told: memory.told || {} };
      const alert = syncAlert({ ...view, connected, quotaLevel: quota ? quotaInfo(quota).level : 'ok' }, next);
      if (alert) {
        next.told = { ...next.told, [alert.id]: Date.now() };
        toast(alert.title, { id: 'senote-sync-alert', description: alert.description, duration: 15000 });
      }
      if (JSON.stringify(next) !== JSON.stringify(memory)) localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* mémoire pleine : la barre latérale montre quand même l'état */
    }
  }, [userId, syncReady, connected, view, quota]);

  // Coupure passagère ou Google indisponible : un nouvel essai sans attendre le filet de 5 minutes.
  useEffect(() => {
    if (!online || (view.status !== 'offline' && view.error !== 'server')) return undefined;
    const timer = setTimeout(syncNow, RETRY_MS);
    return () => clearTimeout(timer);
  }, [online, view, syncNow]);

  // Retour du réseau, passage en arrière-plan ou retour au premier plan, et filet toutes les 5 minutes.
  useEffect(() => {
    const onVisible = () => syncNow();
    const goOnline = () => {
      setOnline(true);
      syncNow();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('senote:background-sync', syncNow); // Android a réveillé SeNote, écran éteint
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(syncNow, INTERVAL_MS);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('senote:background-sync', syncNow);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [syncNow]);

  /** Efface les cahiers de cet appareil (ils restent sur Drive) puis déconnecte. Refusé s'il reste quelque chose à envoyer. */
  const eraseThisDevice = useCallback(async () => {
    if (!session || !connected) return { ok: false, reason: 'disconnected' };
    if (await refuseDuringSchool('Garde ta session ouverte pendant les cours')) return { ok: false, reason: 'school' };
    if (navigator.onLine === false) return { ok: false, reason: 'pending' };
    await session.account.run();
    if (session.account.pending() > 0 || session.account.status() !== 'idle') return { ok: false, reason: 'pending' };
    const wipe = captureAccountData(); // les clés du compte sont fixées avant la déconnexion
    await signOut();
    setTimeout(() => wipe().catch(() => {}), 600); // après le démontage de l'application : plus aucune écriture ne les recrée
    return { ok: true };
  }, [session, connected, signOut]);

  const value = useMemo(() => {
    let { status, error } = view;
    if (drive.needsReconnect) [status, error] = ['error', 'auth'];
    else if (!connected) status = 'disconnected';
    else if (!online) status = 'offline'; // sans réseau, l'état le dit tout de suite
    return {
      enabled: Boolean(session),
      connected,
      needsReconnect: Boolean(drive.needsReconnect) || error === 'scope',
      ...view,
      status,
      error,
      quota: connected ? quota : null,
      folderUrl: () => (session?.repo.rootFolderId() ? `https://drive.google.com/drive/folders/${session.repo.rootFolderId()}` : 'https://drive.google.com/drive/my-drive'),
      showPrompt: Boolean(session) && syncReady && !connected && !drive.prompted && online,
      connecting,
      connect,
      disconnect,
      dismissPrompt,
      syncNow,
      eraseThisDevice,
      recoverLost: () => session.account.recoverLost(),
    };
  }, [session, connected, drive, view, online, quota, syncReady, connecting, connect, disconnect, dismissPrompt, syncNow, eraseThisDevice]);
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};

/** Sans Supabase (développement) : aucune synchronisation, le fournisseur est transparent. */
export const SyncProvider = ({ children }) =>
  supabase ? <AccountSyncProvider>{children}</AccountSyncProvider> : <SyncContext.Provider value={INERT}>{children}</SyncContext.Provider>;

export const useSync = () => useContext(SyncContext);
