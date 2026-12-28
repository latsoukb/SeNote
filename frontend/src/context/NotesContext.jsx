import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { track } from '../lib/telemetry';
import {
  newNotebook as createNotebook,
  newPage as createPage,
  newPdfPage as createPdfPage,
  newFolder as createFolder,
  newSection as createSection,
} from '../mock/mock';
import { ensureNotebookSections, insertSection, notebookHasContent } from '../lib/notebookSections';
import { dedupeById, dedupeNotebooks, mergeWorkspaces } from '../lib/workspaceMerge';
import { deleteFolderPlan, ensureFolderPath, moveFolderTo, restoreFolderPlan } from '../lib/folderTree';
import { merge3 } from '../lib/workspaceDelta';
import { applyChanges } from '../lib/sync/workspaceChanges';
import { checkBackend, fetchWorkspace, saveWorkspace as saveWorkspaceApi } from '../lib/api';
import { addTrashed, restoreNotebook, trashNotebook } from '../lib/trashOps';
import { markPurged, wasPurged } from '../lib/sync/purged';
import { loadWorkspace, saveWorkspace, getStorageLabel, STORAGE_FULL_EVENT, backupKey, wouldExceedWorkspaceLimit, workspaceUnread, writeJournal, followOtherTabs, announceLoadProblem, storageBlocked } from '../lib/dataStore';
import { cleanupPageImages, collectPageImageRefs, collectPdfSourceIds, migrateInlinePageImages } from '../lib/pageImages';
import {
  syncToGoogleDrive,
  mergeWithGoogleDrive,
  restoreMissingPdfSources,
  getDriveStatus as oldDriveStatus,
} from '../lib/googleDriveSync';
import { isDriveConnected } from '../lib/drive/auth';

import { cleanupVersions, keepVersion, versionImageRefs } from '../lib/versions';
import { cleanupRecordings } from '../lib/audio/store';
import { cleanupInkIndex } from '../lib/inkSearch';
import { isPenSessionActive } from '../lib/pointerInput';
import { useEntitlement } from './EntitlementContext';
import { canCreateNotebook, lockedNotebookIds } from '../lib/freemium';
import { userMessage } from '../lib/userMessage';
import { repairStrokeIds } from '../lib/eraser';

const NotesContext = createContext(null);

const emptyTrash = () => ({ notebooks: [], pages: [] });

const migrateNotebook = (nb) =>
  repairStrokeIds(
    ensureNotebookSections({
      ...nb,
      folderId: nb.folderId ?? null,
      pinned: nb.pinned ?? false,
      pageTemplate: nb.pageTemplate ?? 'seyes',
    })
  );

const mapSection = (nb, sectionId, fn) => {
  const migrated = migrateNotebook(nb);
  return {
    ...migrated,
    sections: migrated.sections.map((s) => (s.id === sectionId ? fn(s) : s)),
    updatedAt: Date.now(),
  };
};

const emptyLibrary = () => ({
  folders: [],
  notebooks: [],
  trash: emptyTrash(),
  savedAt: 0,
});

const defaultData = () => emptyLibrary();

/** Enregistrement complet après une pause, et au plus tard au bout de ce délai si on écrit sans s'arrêter. */
const SAVE_PAUSE_MS = 400;
const SAVE_MAX_MS = 4000;
/** Entre deux, le journal note les derniers traits à ce rythme (petit, sans gêner l'écriture). */
const JOURNAL_MS = 250;

/** Ancienne sauvegarde de l'école : elle continue tant que le compte n'a pas connecté Drive, jamais les deux à la fois. */
const getDriveStatus = async () => (isDriveConnected() ? { connected: false } : oldDriveStatus());

export const NotesProvider = ({ children }) => {
  const [folders, setFolders] = useState([]);
  const [notebooks, setNotebooksRaw] = useState([]);
  const { limited, openPremium } = useEntitlement();
  // Cahiers verrouillés (gratuit, au-delà de 3) : lecture seule, jamais supprimés.
  // Les cahiers partagés d'un autre ne comptent pas dans les 3 cahiers gratuits, même gardés après la fin du
  // partage (`keptShare`) : rien ne passe en lecture seule ; en lecture seule, ils sont verrouillés.
  // Les cahiers de devoirs (`devoir`) ne comptent pas non plus.
  const countable = useMemo(() => notebooks.filter((n) => !n.devoir && !n.keptShare && !(n.collab && n.collab.role !== 'owner')), [notebooks]);
  const lockedIds = useMemo(() => {
    const ids = lockedNotebookIds(countable, limited);
    notebooks.forEach((n) => {
      if (n.collab?.role === 'viewer') ids.add(n.id);
    });
    return ids;
  }, [notebooks, countable, limited]);
  const lockedRef = useRef(lockedIds);
  lockedRef.current = lockedIds;
  const notebookCountRef = useRef(0);
  notebookCountRef.current = countable.length;
  const limitedRef = useRef(limited);
  limitedRef.current = limited;

  /**
   * Modification utilisateur de la liste des cahiers. Garde-fou : le contenu (sections,
   * pages) et le titre d'un cahier verrouillé ne changent jamais, quel que soit l'appelant.
   * La synchronisation (Drive) passe par `setNotebooksRaw` : on ne bloque pas le rapatriement.
   */
  const setNotebooks = useCallback((updater) => {
    setNotebooksRaw((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const locked = lockedRef.current;
      if (!locked.size) return next;
      const before = new Map(prev.map((n) => [n.id, n]));
      let changed = false;
      const guarded = next.map((n) => {
        const old = before.get(n.id);
        if (!locked.has(n.id) || !old || (n.sections === old.sections && n.title === old.title)) return n;
        changed = true;
        return { ...n, sections: old.sections, title: old.title, updatedAt: old.updatedAt };
      });
      return changed ? guarded : next;
    });
  }, []);

  /** Création refusée au-delà de la limite gratuite : ouvre l'écran Premium. */
  const creationAllowed = useCallback(() => {
    if (canCreateNotebook(notebookCountRef.current, limitedRef.current)) return true;
    openPremium('limit');
    return false;
  }, [openPremium]);
  const [trash, setTrash] = useState(emptyTrash);
  // Vrai quand les fusions du démarrage (Drive, backend) sont terminées.
  const [bootSyncDone, setBootSyncDone] = useState(false);
  const [ready, setReady] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [lastDriveSync, setLastDriveSync] = useState(null);
  const saveTimerRef = useRef(null);
  const journalTimerRef = useRef(null);
  const unsavedSinceRef = useRef(null);
  const driveTimerRef = useRef(null);
  const driveDebounceRef = useRef(null);
  const workspaceRef = useRef({ folders, notebooks, trash });
  // État juste après la dernière application d'un espace de travail venu du démarrage.
  // Tant que l'état vivant lui est identique, l'élève n'a rien changé depuis.
  const baselineRef = useRef(null);
  const driveSyncInFlightRef = useRef(false);

  const applyWorkspace = useCallback((data) => {
    if (!data) return;
    // Un identifiant ne désigne qu'une entrée : un doublon (même id) n'apparaît qu'une fois.
    // L'arborescence n'est PAS réparée ici : pendant une synchronisation, un parent peut arriver après
    // son contenu. Réécrire les données perdrait le rangement ; la réparation se fait à l'affichage.
    setFolders(dedupeById(data.folders ?? []).map((f) => ({ ...f, icon: f.icon === 'bag' ? 'bag' : 'folder' })));
    setNotebooksRaw(dedupeNotebooks((data.notebooks ?? []).map(migrateNotebook)));
    setTrash(data.trash ?? emptyTrash());
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let local = (await loadWorkspace()) || defaultData();
      // Images de pages intégrées → magasin séparé (ADR 0002). En cas d'échec, on garde l'ancien format.
      try {
        const { data, migrated } = await migrateInlinePageImages(local);
        if (migrated) {
          local = data;
          await saveWorkspace(local);
        }
      } catch (e) {
        console.warn('Migration des images de pages reportée', e);
      }
      if (cancelled) return;
      baselineRef.current = null;
      applyWorkspace(local);
      setReady(true);

      /**
       * Applique un espace de travail venu de Drive ou du serveur. Il a été calculé à partir de
       * l'état lu au lancement : si l'élève a changé quelque chose depuis (un cahier téléchargé
       * depuis la Bibliothèque, une annotation), on fusionne au lieu de remplacer, sinon son
       * travail serait écrasé puis la sauvegarde écrirait l'état écrasé.
       */
      const applyIncoming = (incoming) => {
        const live = workspaceRef.current;
        const base = baselineRef.current;
        const untouched =
          base && live.folders === base.folders && live.notebooks === base.notebooks && live.trash === base.trash;
        baselineRef.current = null;
        applyWorkspace(untouched ? incoming : mergeWorkspaces(live, incoming));
      };

      // Sync Drive au démarrage (web + APK)
      try {
        const driveStatus = await getDriveStatus();
        if (driveStatus.connected) {
          const merged = await mergeWithGoogleDrive(local);
          // `merged === local` : Drive n'a rien de plus récent, rien à appliquer.
          if (!cancelled && merged !== local) applyIncoming(merged);
          // Après les cahiers : originaux PDF absents de la tablette (export net).
          restoreMissingPdfSources(merged).catch((e) => console.warn('Originaux Drive non restaurés', e));
        }
      } catch (e) {
        console.warn('Sync Drive au démarrage ignorée', e);
      }

      try {
        const online = await checkBackend();
        if (online && !cancelled) {
          const remote = await fetchWorkspace();
          const hasRemote =
            (remote.notebooks?.length || 0) > 0 || (remote.folders?.length || 0) > 0;
          if (hasRemote) {
            applyIncoming({
              folders: remote.folders ?? [],
              notebooks: (remote.notebooks ?? []).map(migrateNotebook),
              trash: remote.trash ?? emptyTrash(),
              savedAt: Date.now(),
            });
          } else {
            await saveWorkspaceApi({
              folders: local.folders,
              notebooks: local.notebooks,
              trash: local.trash,
            });
          }
        }
      } catch (e) {
        console.warn('Sync backend échouée, mode local', e);
      }
      if (!cancelled) setBootSyncDone(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyWorkspace]);

  // À jour dès le rendu : la synchronisation (composant enfant, dont les effets passent avant ceux-ci) doit lire l'état courant.
  workspaceRef.current = { folders, notebooks, trash };
  useEffect(() => {
    workspaceRef.current = { folders, notebooks, trash };
    if (ready && !baselineRef.current) baselineRef.current = workspaceRef.current;
  }, [folders, notebooks, trash, ready]);

  // Ménage des images de pages, une fois par session, après les fusions du démarrage :
  // on ne supprime que ce que ni les cahiers, ni la corbeille, ni la copie de secours n'utilisent.
  useEffect(() => {
    if (!bootSyncDone || workspaceUnread()) return undefined;
    const timer = setTimeout(async () => {
      // Versions, sons et textes lus des cahiers disparus (la Corbeille compte comme présente).
      const { notebooks: live, trash: bin } = workspaceRef.current;
      const ids = new Set([...live, ...(bin?.notebooks || []).map((e) => e?.notebook || e)].map((n) => n.id));
      const pageIds = new Set([...live, ...(bin?.notebooks || []).map((e) => e?.notebook || e)].flatMap((n) => (n.sections || []).flatMap((s) => (s.pages || []).map((p) => p.id))));
      let kept;
      try {
        if (ids.size) await cleanupVersions(ids);
        kept = await versionImageRefs();
      } catch {
        return; // versions illisibles : leurs images restent toutes
      }
      if (ids.size) {
        cleanupRecordings(ids).catch(() => {});
        cleanupInkIndex(pageIds).catch(() => {});
      }
      const keep = collectPageImageRefs(workspaceRef.current);
      const keepSources = collectPdfSourceIds(workspaceRef.current);
      kept.images.forEach((r) => keep.add(r));
      kept.sources.forEach((id) => keepSources.add(id));
      try {
        const backup = JSON.parse(localStorage.getItem(backupKey()) || 'null');
        collectPageImageRefs(backup?.data || backup).forEach((r) => keep.add(r));
        collectPdfSourceIds(backup?.data || backup).forEach((id) => keepSources.add(id));
      } catch {
        return; // copie de secours illisible : on ne supprime rien
      }
      cleanupPageImages(keep, keepSources).catch(() => {});
    }, 15000);
    return () => clearTimeout(timer);
  }, [bootSyncDone]);

  // SeNote ouvert dans un autre onglet : ce qu'il enregistre arrive ici, réuni avec ce qui a changé ici.
  useEffect(() => {
    if (!ready) return undefined;
    return followOtherTabs(() => workspaceRef.current, (whole, from = workspaceRef.current) => {
      const join = (key) => (prev) => (prev === from[key] ? whole[key] : merge3(from[key], prev, whole[key]));
      const live = workspaceRef.current;
      workspaceRef.current = { folders: join('folders')(live.folders), notebooks: join('notebooks')(live.notebooks), trash: join('trash')(live.trash) };
      setFolders(join('folders'));
      setNotebooksRaw(join('notebooks'));
      setTrash(join('trash'));
    });
  }, [ready]);

  const isAutoSyncEnabled = useCallback(() => {
    try {
      const raw = localStorage.getItem('senote-settings-v1');
      if (!raw) return true;
      return JSON.parse(raw).googleDriveAutoSync !== false;
    } catch {
      return true;
    }
  }, []);

  const performDriveSync = useCallback(async () => {
    const status = await getDriveStatus();
    if (!status.connected) {
      return { ok: false, error: 'Compte Google Drive non connecté.' };
    }
    if (driveSyncInFlightRef.current) {
      return { ok: false, error: 'Synchronisation déjà en cours…' };
    }

    driveSyncInFlightRef.current = true;
    setDriveSyncing(true);
    try {
      await saveWorkspace(workspaceRef.current);
      const result = await syncToGoogleDrive(workspaceRef.current);
      setLastDriveSync(Date.now());
      if (!result.count) {
        return {
          ok: false,
          error: 'Aucun cahier à synchroniser. Créez un cahier dans l’app (renommer ou changer le modèle de page suffit).',
        };
      }
      if (result.needsReconnect) return { ok: false, error: 'Tes PDF sont à jour, mais la sauvegarde complète attend : reconnecte ton compte Google Drive.' };
      return { ok: true, count: result.count, inFolder: result.inFolder, folderUrl: result.folderUrl };
    } catch (e) {
      console.warn('Sync Google Drive échouée', e);
      return { ok: false, error: userMessage(e, 'Synchronisation impossible') };
    } finally {
      driveSyncInFlightRef.current = false;
      setDriveSyncing(false);
    }
  }, []);

  const flushDriveSync = useCallback(async () => {
    if (!isAutoSyncEnabled()) {
      return { ok: false, error: 'Synchronisation automatique désactivée.' };
    }
    return performDriveSync();
  }, [isAutoSyncEnabled, performDriveSync]);

  const scheduleDriveSync = useCallback(() => {
    if (!isAutoSyncEnabled()) return;
    if (driveDebounceRef.current) clearTimeout(driveDebounceRef.current);
    const run = () => {
      // Stylet posé : l'envoi attend, il figerait le trait en cours.
      if (isPenSessionActive()) driveDebounceRef.current = setTimeout(run, 500);
      else flushDriveSync();
    };
    driveDebounceRef.current = setTimeout(run, 2500);
  }, [isAutoSyncEnabled, flushDriveSync]);

  const persist = useCallback(
    async (payload, syncDrive = false) => {
      const saved = await saveWorkspace(payload);
      try {
        const online = await checkBackend();
        if (online) {
          await saveWorkspaceApi(payload);
        }
      } catch (e) {
        console.warn('Sauvegarde backend échouée', e);
      }
      if (syncDrive) {
        const status = await getDriveStatus();
        if (status.connected) {
          setDriveSyncing(true);
          try {
            await syncToGoogleDrive(payload);
            setLastDriveSync(Date.now());
          } catch (e) {
            console.warn('Sync Google Drive échouée', e);
          } finally {
            setDriveSyncing(false);
          }
        }
      }
      return saved;
    },
    []
  );

  // Alerte quand le stockage local est plein (quota ou workspace trop gros).
  useEffect(() => {
    const onStorageFull = (e) => {
      const detail = e?.detail || {};
      toast.error(
        detail.reason === 'unread'
          ? 'Tes cahiers n’ont pas pu être relus. SeNote réessaie : rien n’est effacé, et ce que tu écris est gardé.'
          : detail.reason === 'lost'
          ? 'Le navigateur a effacé des cahiers de cet appareil. Connecte Google Drive pour retrouver ceux qui y sont. Ce que tu écris maintenant est bien enregistré.'
          : detail.reason === 'damaged'
          ? 'Les cahiers de cet appareil sont abîmés et n’ont pas pu être relus. Une copie est mise de côté. Connecte Google Drive pour retrouver ceux qui y sont.'
          : detail.reason === 'too-large'
          ? 'Cahiers trop lourds pour le stockage local : supprimez des PDF ou des cahiers.'
          : 'Stockage local plein : vos notes ne sont plus sauvegardées. Supprimez des PDF ou des cahiers.',
        { id: 'senote-storage-full', duration: ['damaged', 'lost'].includes(detail.reason) ? 30000 : 10000 }
      );
    };
    window.addEventListener(STORAGE_FULL_EVENT, onStorageFull);
    return () => window.removeEventListener(STORAGE_FULL_EVENT, onStorageFull);
  }, []);
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(announceLoadProblem, 1000);
    // Stockage qui ne répondait pas au démarrage : relu jusqu'à ce que les cahiers reviennent.
    const again = setInterval(() => (storageBlocked() ? saveWorkspace(workspaceRef.current) : clearInterval(again)), 8000);
    return () => {
      clearTimeout(timer);
      clearInterval(again);
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const since = Date.now();
    if (unsavedSinceRef.current === null) unsavedSinceRef.current = since;
    const run = async () => {
      // La sauvegarde bloque l'écran un instant : pas au milieu d'un trait (5 s d'attente au plus).
      if (isPenSessionActive() && Date.now() - since < 5000) {
        saveTimerRef.current = setTimeout(run, 150);
        return;
      }
      saveTimerRef.current = null;
      unsavedSinceRef.current = null;
      await persist(workspaceRef.current, false);
      scheduleDriveSync();
    };
    if (!journalTimerRef.current) {
      journalTimerRef.current = setTimeout(() => {
        journalTimerRef.current = null;
        if (saveTimerRef.current && !writeJournal(workspaceRef.current)) saveWorkspace(workspaceRef.current);
      }, JOURNAL_MS);
    }
    saveTimerRef.current = setTimeout(run, Math.max(0, Math.min(SAVE_PAUSE_MS, unsavedSinceRef.current + SAVE_MAX_MS - since)));
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [folders, notebooks, trash, ready, persist, scheduleDriveSync]);

  // Onglet fermé, rechargé ou mis de côté avant la fin du délai : la sauvegarde en attente part tout de suite
  // (l'écriture locale est immédiate). Un examen à peine commencé garde ainsi sa copie.
  useEffect(() => {
    const flush = () => {
      if (saveTimerRef.current && workspaceRef.current) saveWorkspace(workspaceRef.current);
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;

    const runDriveSync = () => flushDriveSync();
    driveTimerRef.current = setInterval(runDriveSync, 5 * 60_000);

    const onHide = () => {
      // Sauvegarde encore en attente : écrite avant que l'application soit mise de côté.
      if (saveTimerRef.current) saveWorkspace(workspaceRef.current);
      if (driveDebounceRef.current) clearTimeout(driveDebounceRef.current);
      flushDriveSync();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);

    return () => {
      if (driveTimerRef.current) clearInterval(driveTimerRef.current);
      if (driveDebounceRef.current) clearTimeout(driveDebounceRef.current);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [ready, flushDriveSync]);

  const syncNowToDrive = useCallback(async () => {
    if (driveDebounceRef.current) clearTimeout(driveDebounceRef.current);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    await saveWorkspace(workspaceRef.current);
    return performDriveSync();
  }, [performDriveSync]);

  const addNotebook = useCallback((title, cover, pageTemplate, folderId = null) => {
    if (!creationAllowed()) return null;
    const nb = createNotebook(title, cover, pageTemplate, folderId);
    track('notebook_created', { cover: typeof cover === 'string' ? cover : '' });
    setNotebooks((prev) => [nb, ...prev]);
    return nb;
  }, [creationAllowed, setNotebooks]);

  const collabHooksRef = useRef({});
  // L'état de travail (`workspaceRef`) avance tout de suite : dix suppressions dans le même geste
  // partent chacune de la précédente, et les mises à jour React ne font que reproduire le résultat.
  const moveNotebookToTrash = useCallback((id) => {
    const moved = trashNotebook(workspaceRef.current, id);
    if (!moved) return;
    workspaceRef.current = moved.workspace;
    setNotebooks((prev) => prev.filter((n) => n.id !== id));
    setTrash((t) => ({ ...t, notebooks: addTrashed(t.notebooks, moved.entry) }));
    if (moved.original.collab) collabHooksRef.current.onTrash?.(moved.original);
  }, [setNotebooks]);

  const restoreNotebookFromTrash = useCallback((id) => {
    const back = restoreNotebook(workspaceRef.current, id, migrateNotebook);
    if (!back || !creationAllowed()) return false;
    workspaceRef.current = back.workspace;
    notebookCountRef.current += 1;
    setTrash((t) => ({ ...t, notebooks: t.notebooks.filter((n) => n.id !== id) }));
    setNotebooks((prev) => [back.notebook, ...prev.filter((n) => n.id !== id)]);
    return true;
  }, [creationAllowed, setNotebooks]);

  const permanentlyDeleteNotebook = useCallback((id) => {
    markPurged([id]);
    setTrash((t) => ({ ...t, notebooks: t.notebooks.filter((n) => n.id !== id) }));
  }, []);

  const updateNotebook = useCallback((id, patch) => {
    setNotebooks((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n))
    );
  }, [setNotebooks]);

  /**
   * Métadonnées sans effet sur la date de modification (couverture, Favori,
   * dossier) : `updatedAt` ne change que si le contenu change ou qu'on renomme.
   */
  const updateNotebookMeta = useCallback((id, patch) => {
    setNotebooks((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }, [setNotebooks]);

  const moveNotebookToFolder = useCallback((notebookId, folderId) => {
    setNotebooks((prev) =>
      prev.map((n) => (n.id === notebookId ? { ...n, folderId } : n))
    );
  }, [setNotebooks]);

  const togglePinNotebook = useCallback((id) => {
    setNotebooks((prev) =>
      prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
    );
  }, [setNotebooks]);

  const addFolder = useCallback((name, color, symbol = null, parentId = null) => {
    const folder = { ...createFolder(name, color, symbol), parentId: parentId ?? null };
    setFolders((prev) => [...prev, folder]);
    return folder;
  }, []);

  /** Déplace un dossier (avec tout son contenu) dans `parentId` (null = racine). False si interdit (boucle). */
  const moveFolder = useCallback((id, parentId) => {
    if (!moveFolderTo(workspaceRef.current.folders, id, parentId)) return false;
    setFolders((prev) => moveFolderTo(prev, id, parentId) || prev);
    return true;
  }, []);

  /** Crée, ou retrouve, la chaîne de dossiers `names` depuis la racine. Renvoie l'identifiant du dernier. */
  const ensureFolders = useCallback((names) => {
    const created = [];
    const { leafId } = ensureFolderPath(workspaceRef.current.folders, names, (name, parentId) => {
      const folder = { ...createFolder(name), parentId };
      created.push(folder);
      return folder;
    });
    if (created.length) setFolders((prev) => [...prev, ...created]);
    return leafId;
  }, []);

  const updateFolder = useCallback((id, patch) => {
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  /**
   * Supprime un dossier sans rien perdre : sous-dossiers et cahiers remontent d'un niveau.
   * Renvoie ce qu'il faut pour annuler (`restoreFolder`), ou null.
   */
  const deleteFolder = useCallback((id) => {
    const { folders: fs, notebooks: ns } = workspaceRef.current;
    const plan = deleteFolderPlan(fs, ns, id);
    if (!plan) return null;
    setFolders((prev) => deleteFolderPlan(prev, [], id)?.folders || prev);
    setNotebooks((prev) => prev.map((n) => (n.folderId === id ? { ...n, folderId: plan.undo.parentId } : n)));
    return plan.undo;
  }, [setNotebooks]);

  /** Annulation d'une suppression de dossier : même dossier, même place, mêmes contenus. */
  const restoreFolder = useCallback((undo) => {
    setFolders((prev) => restoreFolderPlan(prev, [], undo).folders);
    setNotebooks((prev) => restoreFolderPlan([], prev, undo).notebooks);
  }, [setNotebooks]);

  const addPage = useCallback((notebookId, sectionId, template) => {
    const page = createPage(template);
    setNotebooks((prev) =>
      prev.map((n) =>
        n.id === notebookId
          ? mapSection(n, sectionId, (s) => ({ ...s, pages: [...s.pages, page] }))
          : n
      )
    );
    return page;
  }, [setNotebooks]);

  const insertPageAt = useCallback((notebookId, sectionId, index, template = 'blank') => {
    const page = createPage(template);
    setNotebooks((prev) =>
      prev.map((n) => {
        if (n.id !== notebookId) return n;
        return mapSection(n, sectionId, (s) => {
          const pages = [...s.pages];
          pages.splice(Math.max(0, Math.min(index, pages.length)), 0, page);
          return { ...s, pages };
        });
      })
    );
    return page;
  }, [setNotebooks]);

  const importPdfNotebook = useCallback(
    (title, pdfBackgrounds, cover = 'cover-paper', folderId = null) => {
      if (!creationAllowed()) return null;
      const nb = {
        id: `nb-${Math.random().toString(36).slice(2, 10)}`,
        title: title || 'Document PDF',
        cover,
        pageTemplate: 'blank',
        sourceType: 'pdf',
        folderId,
        pinned: false,
        sections: [
          {
            id: `sec-${Math.random().toString(36).slice(2, 10)}`,
            title: 'Document',
            pages: pdfBackgrounds.map((bg) => createPdfPage(bg)),
          },
        ],
        updatedAt: Date.now(),
        createdAt: Date.now(),
      };
      setNotebooks((prev) => [nb, ...prev]);
      return nb;
    },
    [creationAllowed, setNotebooks]
  );

  /** Ajoute un cahier venu d'un fichier .senote (déjà validé et renuméroté). */
  const addImportedNotebook = useCallback(
    (nb) => {
      if (!creationAllowed()) return null;
      setNotebooks((prev) => [nb, ...prev]);
      return nb;
    },
    [creationAllowed, setNotebooks]
  );

  /** Cahier d'un devoir (travail, correction, copie rendue) : le travail scolaire ne compte pas dans la limite gratuite. */
  const addDevoirNotebook = useCallback(
    (nb) => {
      setNotebooks((prev) => [nb, ...prev]);
      return nb;
    },
    [setNotebooks]
  );

  const appendPdfPagesToNotebook = useCallback((notebookId, sectionId, pdfBackgrounds) => {
    const pages = pdfBackgrounds.map((bg) => createPdfPage(bg));
    setNotebooks((prev) =>
      prev.map((n) =>
        n.id === notebookId
          ? mapSection(n, sectionId, (s) => ({ ...s, pages: [...s.pages, ...pages] }))
          : n
      )
    );
    return pages;
  }, [setNotebooks]);

  const movePageToTrash = useCallback((notebookId, sectionId, pageId) => {
    // Cahier verrouillé : il ne change pas, et rien ne va à la corbeille.
    if (lockedRef.current.has(notebookId)) return;
    const nb = migrateNotebook(workspaceRef.current.notebooks.find((n) => n.id === notebookId));
    const section = nb?.sections.find((s) => s.id === sectionId);
    const page = section?.pages.find((p) => p.id === pageId);
    if (!nb || !section || !page) return;
    const entry = {
      id: `${notebookId}-${pageId}`,
      notebookId,
      sectionId,
      notebookTitle: nb.title,
      sectionTitle: section.title,
      page: { ...page },
      // Position d'origine : « Annuler » remet la page à sa place.
      index: section.pages.findIndex((p) => p.id === pageId),
      deletedAt: Date.now(),
    };
    const without = (list) =>
      list.map((n) => (n.id === notebookId ? mapSection(n, sectionId, (s) => ({ ...s, pages: s.pages.filter((p) => p.id !== pageId) })) : n));
    workspaceRef.current = { ...workspaceRef.current, notebooks: without(workspaceRef.current.notebooks) };
    setNotebooks(without);
    setTrash((t) => ({ ...t, pages: addTrashed(t.pages, entry) }));
  }, [setNotebooks]);

  const restorePageFromTrash = useCallback((trashId) => {
    const entry = workspaceRef.current.trash.pages.find((p) => p.id === trashId);
    if (!entry) return;
    // Sans son cahier (lui-même à la corbeille), la page reste à la corbeille : elle ne se perd pas.
    if (!workspaceRef.current.notebooks.some((n) => n.id === entry.notebookId) || lockedRef.current.has(entry.notebookId)) {
      toast.error('Restaure d’abord le cahier de cette page.');
      return;
    }
    const withPage = (list) =>
      list.map((n) => {
        if (n.id !== entry.notebookId) return n;
        const sectionId = entry.sectionId && n.sections?.some((s) => s.id === entry.sectionId) ? entry.sectionId : n.sections?.[0]?.id;
        if (!sectionId) return n;
        return mapSection(n, sectionId, (s) => {
          if (s.pages.some((p) => p.id === entry.page.id)) return s;
          const pages = [...s.pages];
          const at = sectionId === entry.sectionId && Number.isInteger(entry.index) ? Math.min(Math.max(entry.index, 0), pages.length) : pages.length;
          pages.splice(at, 0, entry.page);
          return { ...s, pages };
        });
      });
    const trashWithout = (t) => ({ ...t, pages: t.pages.filter((p) => p.id !== trashId) });
    workspaceRef.current = { ...workspaceRef.current, notebooks: withPage(workspaceRef.current.notebooks), trash: trashWithout(workspaceRef.current.trash) };
    setTrash(trashWithout);
    setNotebooks(withPage);
  }, [setNotebooks]);

  const permanentlyDeletePage = useCallback((trashId) => {
    setTrash((t) => ({ ...t, pages: t.pages.filter((p) => p.id !== trashId) }));
  }, []);

  const clearTrash = useCallback(() => {
    markPurged(workspaceRef.current.trash.notebooks.map((n) => n.id));
    setTrash({ notebooks: [], pages: [] });
  }, []);

  const deletePage = useCallback((notebookId, sectionId, pageId) => {
    movePageToTrash(notebookId, sectionId, pageId);
  }, [movePageToTrash]);

  const deleteNotebook = useCallback((id) => {
    moveNotebookToTrash(id);
  }, [moveNotebookToTrash]);

  const updatePage = useCallback((notebookId, sectionId, pageId, patch) => {
    setNotebooks((prev) =>
      prev.map((n) =>
        n.id === notebookId
          ? mapSection(n, sectionId, (s) => ({
              ...s,
              pages: s.pages.map((p) => (p.id === pageId ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p)),
            }))
          : n
      )
    );
  }, [setNotebooks]);

  /** Remet le contenu d'une version ; l'état présent est gardé d'abord. Renvoie de quoi annuler. */
  const restoreVersion = useCallback(async (id, sections) => {
    const current = workspaceRef.current.notebooks.find((n) => n.id === id);
    if (!current || current.collab || lockedRef.current.has(id)) return null;
    await keepVersion(current);
    const put = (value) => setNotebooks((prev) => prev.map((n) => (n.id === id ? migrateNotebook({ ...n, sections: value, updatedAt: Date.now() }) : n)));
    put(sections);
    return () => put(current.sections);
  }, [setNotebooks]);

  const setPageTemplate = useCallback((notebookId, sectionId, pageId, template) => {
    updatePage(notebookId, sectionId, pageId, { template, pdfBackground: undefined, pdfSource: undefined });
  }, [updatePage]);

  /** Papier de tout le cahier (les pages PDF gardent le leur). Renvoie de quoi remettre le papier de chaque page. */
  const setNotebookTemplate = useCallback((notebookId, template) => {
    const before = workspaceRef.current.notebooks.find((n) => n.id === notebookId);
    const old = new Map((before?.sections || []).flatMap((s) => s.pages.map((p) => [p.id, p.template])));
    const put = (notebookTemplate, templateOf) =>
      setNotebooks((prev) =>
        prev.map((n) =>
          n.id === notebookId
            ? {
                ...n,
                pageTemplate: notebookTemplate,
                sections: n.sections.map((s) => ({
                  ...s,
                  pages: s.pages.map((p) => {
                    const next = p.pdfBackground ? p.template : templateOf(p);
                    return next === p.template ? p : { ...p, template: next };
                  }),
                })),
                updatedAt: Date.now(),
              }
            : n
        )
      );
    put(template, () => template);
    // Annuler : seules les pages encore sur ce papier reprennent l'ancien.
    return () => put(before?.pageTemplate ?? 'seyes', (p) => (p.template === template && old.has(p.id) ? old.get(p.id) : p.template));
  }, [setNotebooks]);

  const addSection = useCallback((notebookId, title) => {
    const section = createSection(title || `Onglet`, 'blank');
    setNotebooks((prev) =>
      prev.map((n) =>
        n.id === notebookId
          ? { ...n, sections: [...n.sections, section], updatedAt: Date.now() }
          : n
      )
    );
    return section;
  }, [setNotebooks]);

  /**
   * Nouvel intercalaire fait de pages importées (Bibliothèque : « Ajouter à un cahier existant »),
   * au début, à la fin, ou après une page précise (`position`, voir `insertSection`).
   * Renvoie le rang de la première page insérée, toutes pages confondues.
   */
  const insertPdfSection = useCallback((notebookId, title, pdfBackgrounds, extra = {}, position = { kind: 'end' }) => {
    const section = {
      ...createSection(title || 'Document', 'blank'),
      pages: pdfBackgrounds.map((bg) => createPdfPage(bg)),
      ...extra,
    };
    // Le rang de la première page insérée se calcule sur l'état courant, pas dans la fonction de mise à jour.
    const current = workspaceRef.current.notebooks.find((n) => n.id === notebookId);
    const firstPageIndex = current ? insertSection(migrateNotebook(current).sections, section, position).firstPageIndex : 0;
    setNotebooks((prev) =>
      prev.map((n) =>
        n.id === notebookId
          ? { ...n, sections: insertSection(migrateNotebook(n).sections, section, position).sections, updatedAt: Date.now() }
          : n
      )
    );
    return { section, firstPageIndex };
  }, [setNotebooks]);

  const addPdfSection = useCallback(
    (notebookId, title, pdfBackgrounds, extra = {}) => insertPdfSection(notebookId, title, pdfBackgrounds, extra, { kind: 'end' }).section,
    [insertPdfSection]
  );

  const updateSection = useCallback((notebookId, sectionId, patch) => {
    setNotebooks((prev) =>
      prev.map((n) =>
        n.id === notebookId
          ? mapSection(n, sectionId, (s) => ({ ...s, ...patch }))
          : n
      )
    );
  }, [setNotebooks]);

  const deleteSection = useCallback((notebookId, sectionId) => {
    setNotebooks((prev) =>
      prev.map((n) => {
        if (n.id !== notebookId || n.sections.length <= 1) return n;
        return {
          ...n,
          sections: n.sections.filter((s) => s.id !== sectionId),
          updatedAt: Date.now(),
        };
      })
    );
  }, [setNotebooks]);

  const getNotebook = useCallback(
    (id) => notebooks.find((n) => n.id === id),
    [notebooks]
  );

  /**
   * Pont pour la synchronisation de compte (édition publique) : lecture de l'espace de travail,
   * application des changements reçus et contrôle de la place disponible. Les changements passent
   * par des mises à jour fonctionnelles : ce que l'utilisateur écrit en même temps n'est pas écrasé.
   */
  const syncBridge = useMemo(() => {
    let batchBytes = 0;
    const size = (v) => (v ? JSON.stringify(v).length : 0);
    return {
      // Les cahiers partagés ont leur propre échange : la synchronisation personnelle ne les voit pas.
      read: () => {
        const w = workspaceRef.current;
        return w.notebooks.some((n) => n.collab) ? { ...w, notebooks: w.notebooks.filter((n) => !n.collab) } : w;
      },
      normalize: migrateNotebook,
      wasPurged,
      canFit: (incoming, replacing) => {
        const extra = size(incoming) - size(replacing);
        if (extra <= 0) return true;
        if (wouldExceedWorkspaceLimit(batchBytes + extra)) return false;
        batchBytes += extra;
        return true;
      },
      apply: (changes) => {
        batchBytes = 0;
        workspaceRef.current = applyChanges(workspaceRef.current, changes);
        setNotebooksRaw((prev) => dedupeNotebooks(applyChanges({ notebooks: prev }, changes).notebooks));
        setTrash((t) => applyChanges({ trash: t }, changes).trash);
        setFolders((f) => applyChanges({ folders: f }, changes).folders);
      },
    };
  }, []);

  /**
   * Pont pour les cahiers partagés : écrit sans passer par le verrou de lecture seule (c'est le serveur
   * qui décide des droits), et sans toucher à la date de modification locale.
   */
  const [movedIds, setMovedIds] = useState({});
  const collabBridge = useMemo(() => {
    const write = (fn) => {
      workspaceRef.current = { ...workspaceRef.current, notebooks: fn(workspaceRef.current.notebooks) };
      setNotebooksRaw((prev) => fn(prev));
    };
    return {
      read: (id) => workspaceRef.current.notebooks.find((n) => n.id === id) || null,
      all: () => workspaceRef.current.notebooks.filter((n) => n.collab),
      upsert: (nb) => write((list) => (list.some((n) => n.id === nb.id) ? list.map((n) => (n.id === nb.id ? nb : n)) : [nb, ...list])),
      update: (id, fn) => write((list) => list.map((n) => (n.id === id ? fn(n) : n))),
      normalize: migrateNotebook,
      // Début du partage : le cahier prend son identifiant partagé, à la même place. Rien en corbeille :
      // c'est le même cahier. Ses pages déjà à la corbeille le suivent.
      adopt: (oldId, shared) => {
        const pages = (list) => list.map((p) => (p.notebookId === oldId ? { ...p, notebookId: shared.id } : p));
        const swap = (list) => list.filter((n) => n.id !== shared.id).map((n) => (n.id === oldId ? shared : n));
        workspaceRef.current = { ...workspaceRef.current, trash: { ...workspaceRef.current.trash, pages: pages(workspaceRef.current.trash.pages) } };
        write((list) => (list.some((n) => n.id === oldId) ? swap(list) : [shared, ...list]));
        setTrash((t) => ({ ...t, pages: pages(t.pages) }));
        setMovedIds((m) => ({ ...m, [oldId]: shared.id }));
        markPurged([oldId]); // la sauvegarde en ligne oublie l'ancien identifiant
      },
      // Fin du partage : le même cahier reste, ordinaire. Même identifiant : il reste ouvert, à sa place.
      detach: (id) =>
        write((list) =>
          list.map((n) => {
            if (n.id !== id || !n.collab) return n;
            const { collab, ...plain } = n;
            return { ...plain, ...(collab.role !== 'owner' ? { keptShare: true } : {}), updatedAt: Date.now() };
          })
        ),
      // Invité de nouveau sur le même cahier : la copie gardée prend un autre identifiant avant l'arrivée du partagé.
      setAside: (id, copyId) =>
        write((list) => list.map((n) => (n.id === id && !n.collab ? { ...n, id: copyId, title: `${n.title} (copie)` } : n))),
      setHooks: (h) => {
        collabHooksRef.current = h || {};
      },
    };
  }, []);

  if (!ready) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-chrome-950">
        <p className="text-slate-500 text-sm">Chargement des cahiers…</p>
      </div>
    );
  }

  return (
    <NotesContext.Provider
      value={{
        folders,
        notebooks,
        trash,
        storageLabel: getStorageLabel(),
        driveSyncing,
        lastDriveSync,
        syncNowToDrive,
        addNotebook,
        deleteNotebook,
        moveNotebookToTrash,
        restoreNotebookFromTrash,
        permanentlyDeleteNotebook,
        updateNotebook,
        updateNotebookMeta,
        moveNotebookToFolder,
        togglePinNotebook,
        addFolder,
        moveFolder,
        ensureFolders,
        updateFolder,
        deleteFolder,
        restoreFolder,
        addPage,
        insertPageAt,
        importPdfNotebook,
        addImportedNotebook,
        addDevoirNotebook,
        appendPdfPagesToNotebook,
        deletePage,
        movePageToTrash,
        restorePageFromTrash,
        permanentlyDeletePage,
        emptyTrash: clearTrash,
        updatePage,
        restoreVersion,
        setPageTemplate,
        setNotebookTemplate,
        addSection,
        addPdfSection,
        insertPdfSection,
        updateSection,
        deleteSection,
        getNotebook,
        syncBridge,
        collabBridge,
        syncReady: bootSyncDone,
        isNotebookLocked: (id) => lockedIds.has(id),
        canCreateNotebook: canCreateNotebook(countable.length, limited),
        movedIds,
      }}
    >
      {children}
    </NotesContext.Provider>
  );
};

export const useNotes = () => {
  const ctx = useContext(NotesContext);
  if (!ctx) throw new Error('useNotes must be used inside NotesProvider');
  return ctx;
};
