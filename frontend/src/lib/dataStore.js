// Stockage local : double cle alternee + copie de secours.
// Regle : jamais ecraser des donnees valides par un etat vide,
// et jamais perdre les donnees a cause d'un JSON corrompu ou du quota.
import { scopedKey } from './accountScope';
import { createStore } from './idbStore';

const BASE_KEY = 'senote-data-v3';
/** Clés du compte actif (inchangées en édition école et pour le propriétaire de l'appareil). */
export const storageKey = () => scopedKey(BASE_KEY);
export const backupKey = () => scopedKey(`${BASE_KEY}.bak`);
const LEGACY_KEYS = ['senote-data-v2', 'senote-data-v1'];

// Plafond du JSON dans localStorage : ~5 Mo en tout et 2 copies (primaire + secours), donc 2 Mo.
// Au-dela, l'espace de travail part dans IndexedDB (bien plus grand) et localStorage ne garde qu'un renvoi :
// rien ne doit etre refuse parce que l'appareil est rempli.
export const WORKSPACE_SIZE_LIMIT = 2_000_000;
/** Plafond total quand IndexedDB est disponible. */
export const WORKSPACE_MAX = 40_000_000;
const overflow = createStore('senote-workspace');
const hasOverflow = () => typeof indexedDB !== 'undefined' && indexedDB !== null;
const limit = () => (hasOverflow() ? WORKSPACE_MAX : WORKSPACE_SIZE_LIMIT);
let currentSize = 0; // taille du dernier etat rangé à part
let unread = false; // l'etat rangé à part n'a pas pu être relu : on n'écrit plus par-dessus
let sequence = 0;
let previousApart = null;
/** Vrai si les données de l'appareil n'ont pas pu être relues : aucun ménage ne doit avoir lieu. */
export const workspaceUnread = () => unread;

const isPointer = (raw) => {
  try {
    return Boolean(raw) && JSON.parse(raw)?.apart === true;
  } catch {
    return false;
  }
};
export const STORAGE_FULL_EVENT = 'senote:storage-full';

let lastStorageFullNotifiedAt = 0;
// Vrai des qu'un workspace valide a ete lu ou ecrit dans cette session.
// Sert a ne pas ecraser des donnees valides par un etat vide au demarrage.
let bootLoadedValid = false;

const isQuotaError = (err) =>
  Boolean(
    err &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22)
  );

const notifyStorageFull = (detail) => {
  const now = Date.now();
  if (now - lastStorageFullNotifiedAt < 60_000) return; // alerte max 1x/min
  lastStorageFullNotifiedAt = now;
  try {
    window.dispatchEvent(new CustomEvent(STORAGE_FULL_EVENT, { detail }));
  } catch {
    /* ignore */
  }
};

const readRaw = (key) => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeRaw = (key, raw) => {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, raw);
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      notifyStorageFull({ reason: 'quota', key });
    } else {
      console.warn('Ecriture stockage impossible', err);
    }
    return false;
  }
};

const parseWorkspace = (raw) => {
  if (!raw) return null;
  try {
    return unwrapWorkspace(JSON.parse(raw));
  } catch {
    return null;
  }
};

const isEmptyWorkspace = (data) =>
  !data ||
  ((data.folders?.length || 0) === 0 &&
    (data.notebooks?.length || 0) === 0 &&
    (data.trash?.notebooks?.length || 0) === 0 &&
    (data.trash?.pages?.length || 0) === 0);

// Vrai si une copie stockee contient des cahiers / dossiers.
const storedHasContent = () => {
  if (isPointer(readRaw(storageKey()))) return true;
  for (const key of [storageKey(), backupKey()]) {
    const data = parseWorkspace(readRaw(key));
    if (data && !isEmptyWorkspace(data)) return true;
  }
  return false;
};

/** Enveloppe avec horodatage pour sync Drive */
export const wrapWorkspace = (data) => ({
  version: 3,
  savedAt: Date.now(),
  folders: data.folders,
  notebooks: data.notebooks,
  trash: data.trash,
});

export const unwrapWorkspace = (payload) => {
  if (!payload) return null;
  if (payload.folders && payload.notebooks) {
    return {
      folders: payload.folders,
      notebooks: payload.notebooks,
      trash: payload.trash ?? { notebooks: [], pages: [] },
      savedAt: payload.savedAt ?? 0,
    };
  }
  return null;
};

// Lecture : primaire, sinon secours (avec reparation), sinon anciennes cles.
// Un JSON corrompu ne donne jamais une bibliotheque vide.
export const loadWorkspace = async () => {
  unread = false;
  currentSize = 0;
  if (isPointer(readRaw(storageKey()))) {
    const kept = unwrapWorkspace(await overflow.get(storageKey())) || unwrapWorkspace(await overflow.get(backupKey()));
    if (kept) {
      bootLoadedValid = true;
      currentSize = JSON.stringify(kept).length;
      return kept;
    }
    unread = true;
    notifyStorageFull({ reason: 'unread' });
    return null;
  }
  const primary = parseWorkspace(readRaw(storageKey()));
  if (primary) {
    bootLoadedValid = true;
    return primary;
  }
  const backupRaw = readRaw(backupKey());
  const backup = parseWorkspace(backupRaw);
  if (backup) {
    bootLoadedValid = true;
    // Reparation : on remet la copie de secours comme copie primaire.
    if (backupRaw) writeRaw(storageKey(), backupRaw);
    return backup;
  }
  for (const key of LEGACY_KEYS) {
    const legacy = parseWorkspace(readRaw(key));
    if (legacy) {
      bootLoadedValid = true;
      return legacy;
    }
  }
  return null;
};

// Ecriture : try/catch quota + copie de secours de l'etat precedent.
// Renvoie null si la sauvegarde a ete refusee (vide suspecte, trop gros, quota).
export const saveWorkspace = async (data) => {
  const payload = wrapWorkspace(data);
  const raw = JSON.stringify(payload);
  sequence += 1;
  const mine = sequence;

  if (unread) return null;
  if (raw.length > limit()) {
    notifyStorageFull({ reason: 'too-large', size: raw.length, limit: limit() });
    return null;
  }

  // Garde-fou : si le demarrage n'a jamais lu de donnees valides et qu'une
  // copie stockee contient des cahiers, on n'ecrase pas avec un etat vide.
  if (isEmptyWorkspace(payload) && !bootLoadedValid && storedHasContent()) {
    console.warn(
      'Sauvegarde vide refusee : donnees locales presentes mais illisibles au demarrage.'
    );
    return null;
  }

  // Le cas courant s'ecrit tout de suite, sans attendre (fermeture de l'application comprise).
  if (raw.length <= WORKSPACE_SIZE_LIMIT) {
    const previousRaw = readRaw(storageKey());
    if (writeRaw(storageKey(), raw)) {
      // Copie de secours = etat precedent (celui d'avant cette ecriture).
      // S'il n'y a pas encore de secours, on y met l'etat courant.
      const keep = previousRaw && previousRaw !== raw && !isPointer(previousRaw) ? previousRaw : null;
      if (keep) writeRaw(backupKey(), keep);
      else if (!readRaw(backupKey())) writeRaw(backupKey(), raw);
      currentSize = 0;
      bootLoadedValid = true;
      return payload;
    }
    if (!hasOverflow()) return null;
  }

  // Trop gros pour localStorage : rangé dans IndexedDB, avec l'etat precedent en secours.
  const [main, spare] = [storageKey(), backupKey()];
  if (previousApart) await overflow.set(spare, previousApart);
  if (!(await overflow.set(main, payload))) {
    notifyStorageFull({ reason: 'quota' });
    return null;
  }
  previousApart = payload;
  if (mine !== sequence) return payload; // une ecriture plus recente a pris le relais
  const pointer = JSON.stringify({ version: 3, apart: true, savedAt: payload.savedAt });
  if (!writeRaw(main, pointer)) {
    // Plus de place même pour le renvoi : la copie de secours de localStorage la rend.
    try {
      localStorage.removeItem(spare);
    } catch {
      return null;
    }
    if (!writeRaw(main, pointer)) return null;
  }
  currentSize = raw.length;
  bootLoadedValid = true;
  return payload;
};

/** Taille estimee du JSON workspace (octets). */
export const estimateWorkspaceBytes = (data) => JSON.stringify(wrapWorkspace(data)).length;

/** Taille actuelle de la copie primaire stockee (octets). */
export const getStoredWorkspaceBytes = () => currentSize || readRaw(storageKey())?.length || 0;

/** Vrai si ajouter `additionalBytes` depasserait le plafond local. */
export const wouldExceedWorkspaceLimit = (additionalBytes) =>
  getStoredWorkspaceBytes() + additionalBytes > limit();

export const getStorageLabel = () => 'Navigateur (local)';
