// Stockage local : double cle alternee + copie de secours.
// Regle : jamais ecraser des donnees valides par un etat vide,
// et jamais perdre les donnees a cause d'un JSON corrompu ou du quota.
import { scopedKey } from './accountScope';

const BASE_KEY = 'senote-data-v3';
/** Clés du compte actif (inchangées en édition école et pour le propriétaire de l'appareil). */
export const storageKey = () => scopedKey(BASE_KEY);
export const backupKey = () => scopedKey(`${BASE_KEY}.bak`);
const LEGACY_KEYS = ['senote-data-v2', 'senote-data-v1'];

// Plafond du JSON workspace : localStorage ~5 Mo, et on garde 2 copies
// (primaire + secours), donc on plafonne le workspace a 2 Mo.
export const WORKSPACE_SIZE_LIMIT = 2_000_000;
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

  if (raw.length > WORKSPACE_SIZE_LIMIT) {
    notifyStorageFull({
      reason: 'too-large',
      size: raw.length,
      limit: WORKSPACE_SIZE_LIMIT,
    });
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

  const previousRaw = readRaw(storageKey());
  if (!writeRaw(storageKey(), raw)) return null;
  // Copie de secours = etat precedent (celui d'avant cette ecriture).
  // S'il n'y a pas encore de secours, on y met l'etat courant.
  if (previousRaw && previousRaw !== raw) writeRaw(backupKey(), previousRaw);
  else if (!readRaw(backupKey())) writeRaw(backupKey(), raw);
  bootLoadedValid = true;
  return payload;
};

/** Taille estimee du JSON workspace (octets). */
export const estimateWorkspaceBytes = (data) => JSON.stringify(wrapWorkspace(data)).length;

/** Taille actuelle de la copie primaire stockee (octets). */
export const getStoredWorkspaceBytes = () => readRaw(storageKey())?.length || 0;

/** Vrai si ajouter `additionalBytes` depasserait le plafond local. */
export const wouldExceedWorkspaceLimit = (additionalBytes) =>
  getStoredWorkspaceBytes() + additionalBytes > WORKSPACE_SIZE_LIMIT;

export const getStorageLabel = () => 'Navigateur (local)';
