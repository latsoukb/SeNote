import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { isPublicEdition } from '../lib/edition';
import { supabase } from '../lib/supabase';
import { createSyncEngine } from '../lib/sync/engine';
import { createImageStorage, supabaseSyncApi } from '../lib/sync/api';
import { captureAccountData, localImages, syncStore } from '../lib/sync/localAdapters';
import { useAuth } from './AuthContext';
import { useNotes } from './NotesContext';

const INERT = {
  enabled: false,
  status: 'off',
  pending: 0,
  lastSyncAt: 0,
  syncNow: async () => {},
  eraseThisDevice: async () => ({ ok: false }),
};

const SyncContext = createContext(INERT);

const newId = () => `nb-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const DEBOUNCE_MS = 3000;
const INTERVAL_MS = 5 * 60_000;

const PublicSyncProvider = ({ children }) => {
  const { user, signOut } = useAuth();
  const { notebooks, folders, trash, syncBridge, syncReady } = useNotes();
  const [view, setView] = useState({ status: 'idle', pending: 0, lastSyncAt: 0 });
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const engineRef = useRef(null);
  const debounceRef = useRef(null);

  // Un moteur par compte (le fournisseur est recréé quand le compte change).
  const engine = useMemo(() => {
    if (!user?.id) return null;
    const e = createSyncEngine({
      api: supabaseSyncApi,
      workspace: syncBridge,
      store: syncStore,
      images: createImageStorage(user.id, localImages),
      newId,
      emit: (evt) => {
        if (evt.type === 'status') setView({ status: evt.status, pending: evt.pending, lastSyncAt: evt.lastSyncAt });
        else if (evt.type === 'conflict') {
          toast(`« ${evt.title} » a été modifié sur deux appareils`, {
            description: `La version la plus récente est gardée. L’autre est conservée dans « ${evt.copyTitle} ».`,
            duration: 10000,
          });
        } else if (evt.type === 'folderConflict') {
          toast(`Le dossier « ${evt.name} » a été modifié sur un autre appareil`, { description: 'La version la plus récente est gardée.' });
        } else if (evt.type === 'removed') {
          toast(evt.count > 1 ? `${evt.count} cahiers supprimés depuis un autre appareil` : 'Un cahier a été supprimé depuis un autre appareil');
        } else if (evt.type === 'safeguard') {
          toast('Des cahiers manquaient sur cet appareil', { description: 'Ils ont été restaurés depuis ton compte.', duration: 10000 });
        } else if (evt.type === 'blocked') {
          toast.error(evt.count > 1 ? `${evt.count} cahiers n’ont pas pu être téléchargés` : 'Un cahier n’a pas pu être téléchargé', {
            id: 'senote-sync-blocked',
            description: 'Cet appareil manque de place. Supprime des PDF ou des cahiers, puis réessaie.',
            duration: 10000,
          });
        } else if (evt.type === 'skipped') {
          toast.error(`« ${evt.title || 'Un cahier'} » n’est pas synchronisé`, {
            description: evt.reason === 'limit' ? 'Tu as atteint le nombre maximum de cahiers synchronisés.' : 'Il est trop volumineux pour être envoyé sur ton compte. Il reste sur cet appareil.',
            duration: 10000,
          });
        }
      },
    });
    engineRef.current = e;
    return e;
  }, [user?.id, syncBridge]);

  const syncNow = useCallback(() => (engine && navigator.onLine !== false ? engine.run() : Promise.resolve()), [engine]);

  // Lancement : dès que les cahiers de l'appareil sont prêts.
  useEffect(() => {
    if (engine && syncReady) engine.run();
  }, [engine, syncReady]);

  // Une modification : le « à envoyer » se met à jour tout de suite, l'envoi part après une courte pause.
  useEffect(() => {
    if (!engine || !syncReady) return undefined;
    const pending = engine.pending();
    setView((v) => (v.pending === pending ? v : { ...v, pending }));
    if (!pending) return undefined;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(syncNow, DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
  }, [engine, syncReady, notebooks, folders, trash, syncNow]);

  // Retour du réseau, retour au premier plan, et filet toutes les 5 minutes.
  useEffect(() => {
    if (!engine) return undefined;
    const onVisible = () => document.visibilityState === 'visible' && syncNow();
    const goOnline = () => {
      setOnline(true);
      syncNow();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(syncNow, INTERVAL_MS);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [engine, syncNow]);

  /** Efface les cahiers de cet appareil (ils restent sur le compte) puis déconnecte. Refusé s'il reste des modifications à envoyer. */
  const eraseThisDevice = useCallback(async () => {
    if (!engine) return { ok: false, reason: 'off' };
    if (navigator.onLine !== false) await engine.run();
    if (engine.pending() > 0 || engine.status() !== 'idle') return { ok: false, reason: 'pending', pending: engine.pending() };
    const wipe = captureAccountData(); // les clés du compte sont fixées avant la déconnexion
    await signOut();
    setTimeout(() => wipe().catch(() => {}), 600); // après le démontage de l'application : plus aucune écriture ne les recrée
    return { ok: true };
  }, [engine, signOut]);

  const value = useMemo(
    // Sans réseau, l'état le dit tout de suite, sans attendre une tentative qui échouerait.
    () => ({ enabled: Boolean(engine), ...view, status: online ? view.status : 'offline', syncNow, eraseThisDevice }),
    [engine, view, online, syncNow, eraseThisDevice]
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};

/** Édition école (ou sans Supabase) : aucune synchronisation, le fournisseur est transparent. */
export const SyncProvider = ({ children }) =>
  isPublicEdition() && supabase ? <PublicSyncProvider>{children}</PublicSyncProvider> : <SyncContext.Provider value={INERT}>{children}</SyncContext.Provider>;

export const useSync = () => useContext(SyncContext);
