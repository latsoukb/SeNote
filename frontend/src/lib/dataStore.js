// Stockage local : double cle alternee + copie de secours.
// Regle : jamais ecraser des donnees valides par un etat vide,
// et jamais perdre les donnees a cause d'un JSON corrompu ou du quota.
import { hasDeviceOwner, scopedKey } from './accountScope';
import { createStore } from './idbStore';
import { diff, mergeWorkspace3, patch } from './workspaceDelta';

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

/** Cet onglet. `known` : dernier état commun avec le stockage (`raw` tel qu'écrit, `base` en objets, `seen` par onglet). */
const TAB = Math.random().toString(36).slice(2, 10);
const MAX_SEEN = 40;
let known = { key: null, raw: null, base: null, seen: {} };
let turn = 0; // rang des écritures de cet onglet
let written = 0; // rang de la dernière réussie
let latest = null; // dernier état confié au journal
let absorbed = []; // journaux d'une session interrompue, repris dans l'état chargé
let problem = null; // 'unread', 'damaged' ou 'lost' : ce que la lecture du démarrage n'a pas pu relire
let listener = null; // l'application, prévenue de ce qu'un autre onglet a écrit

const EMPTY = { folders: [], notebooks: [], trash: { notebooks: [], pages: [] } };
const parts = (w) => ({ folders: w?.folders || [], notebooks: w?.notebooks || [], trash: w?.trash || EMPTY.trash });

/* Journal : ce qui a changé depuis le dernier enregistrement complet. Petit et écrit tout de suite, il
   survit à un plantage, et à une fermeture plus rapide qu'IndexedDB. Un par onglet. */
const journalPrefix = () => `${scopedKey(`${BASE_KEY}.journal`)}.`;
const journalKeys = () => {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(journalPrefix()));
  } catch {
    return [];
  }
};
const drop = (key) => {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignoré */
  }
};

/** Note ce qui n'est pas encore enregistré. Faux si ce n'est pas possible : il faut alors tout enregistrer. */
export const writeJournal = (data) => {
  if (!known.base || known.key !== storageKey()) return false;
  latest = data;
  const delta = diff(parts(known.base), parts(data));
  const key = journalPrefix() + TAB;
  if (!delta) {
    drop(key);
    return true;
  }
  const done = writeRaw(key, JSON.stringify({ at: Date.now(), delta }));
  // Stockage illisible : le journal porte seul le travail, et contient déjà ce qui venait des précédents.
  if (done && unread) {
    absorbed.forEach(drop);
    absorbed = [];
  }
  return done;
};

const readJournals = () =>
  journalKeys()
    .map((key) => {
      try {
        return { key, ...JSON.parse(readRaw(key)) };
      } catch {
        return { key };
      }
    })
    .sort((a, b) => (a.at || 0) - (b.at || 0));

/** L'état `data` est enregistré : il devient la base commune, le journal ne garde que la suite. */
const remember = (raw, data, seen) => {
  known = { key: storageKey(), raw, base: data, seen };
  written = seen[TAB];
  absorbed.forEach(drop);
  absorbed = [];
  if (latest && latest !== data) writeJournal(latest);
  else drop(journalPrefix() + TAB);
};

const nextSeen = (theirs) => {
  turn += 1;
  const { [TAB]: _mine, ...others } = { ...known.seen, ...theirs };
  return Object.fromEntries([...Object.entries(others).slice(1 - MAX_SEEN), [TAB, turn]]);
};

/** Un autre onglet a écrit : sa version et la mienne réunies. S'il n'avait pas lu ma dernière écriture, rien n'est pris pour une suppression. */
const reunite = (mine, theirs, seen) => {
  const sawMe = !written || (seen?.[TAB] || 0) >= written;
  return mergeWorkspace3(sawMe ? known.base : null, parts(mine), parts(theirs));
};

const locked = (action) =>
  typeof navigator !== 'undefined' && navigator.locks?.request ? navigator.locks.request(storageKey(), action) : action();

/** À dire une fois l'écran affiché : pendant la lecture, rien ne peut encore montrer un message. */
export const announceLoadProblem = () => problem && notifyStorageFull({ reason: problem });

const setAsideKey = () => scopedKey('senote-illisible');
/** Vrai si les données de l'appareil n'ont pas pu être relues : aucun ménage ne doit avoir lieu. */
export const workspaceUnread = () => unread || Boolean(readRaw(setAsideKey()));

const isPointer = (raw) => {
  try {
    return Boolean(raw) && JSON.parse(raw)?.apart === true;
  } catch {
    return false;
  }
};
/** Vrai tant que le stockage n'a pas répondu : l'enregistrement complet attend. */
export const storageBlocked = () => unread;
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

// L'appelant décide s'il faut alerter : souvent, IndexedDB prend le relais et rien n'est perdu.
const writeRaw = (key, raw) => {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, raw);
    return true;
  } catch (err) {
    if (!isQuotaError(err)) console.warn('Ecriture stockage impossible', err);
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

/** Cahiers écrits sur cet appareil avant tout compte Google : ils rejoindront le premier connecté. */
export const hasNotebooksWithoutAccount = () => !hasDeviceOwner() && storedHasContent();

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
      ...(payload.seen ? { seen: payload.seen } : {}),
    };
  }
  return null;
};

// Lecture : primaire, sinon secours (avec reparation), sinon anciennes cles.
// Un JSON corrompu ne donne jamais une bibliotheque vide.
const loadStored = async () => {
  if (isPointer(readRaw(storageKey()))) {
    const kept = unwrapWorkspace(await overflow.get(storageKey())) || unwrapWorkspace(await overflow.get(backupKey()));
    if (kept) {
      bootLoadedValid = true;
      currentSize = JSON.stringify(kept).length;
      return kept;
    }
    const keys = await overflow.keys();
    if (keys && ![storageKey(), backupKey()].some((k) => keys.includes(k))) {
      // Le magasin se lit, mais les cahiers n'y sont plus (effacés par le navigateur) : attendre ne les fera
      // pas revenir, et refuser d'enregistrer perdrait tout ce qui est écrit ensuite.
      problem = 'lost';
      writeRaw(setAsideKey(), String(Date.now()));
      const older = parseWorkspace(readRaw(backupKey()));
      bootLoadedValid = true;
      return older;
    }
    unread = true;
    problem = 'unread';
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
  return setAside();
};

/**
 * Les deux copies existent mais ne se lisent plus. Elles sont mises de côté (jamais effacées) et l'élève est
 * prévenu ; sans place pour les garder, plus rien n'est écrit par-dessus.
 */
const setAside = async () => {
  const damaged = [storageKey(), backupKey()].map((key) => [key, readRaw(key)]).filter(([, raw]) => raw);
  if (!damaged.length) return null;
  const at = Date.now();
  let kept = hasOverflow();
  for (const [key, raw] of damaged) kept = kept && (await overflow.set(`${key}.illisible.${at}`, raw)) === true;
  if (kept && writeRaw(setAsideKey(), String(at))) damaged.forEach(([key]) => drop(key));
  else unread = true;
  problem = unread ? 'unread' : 'damaged';
  return null;
};

const seenIn = (payload) => payload?.seen || {};

export const loadWorkspace = async () => {
  unread = false;
  problem = null;
  currentSize = 0;
  latest = null;
  absorbed = [];
  const before = readRaw(storageKey());
  const stored = await loadStored();
  known = { key: storageKey(), raw: isPointer(before) ? before : readRaw(storageKey()), base: stored || EMPTY, seen: stored?.seen || {} };
  // Fermeture brutale, ou stockage illisible la dernière fois : ce qui n'était que dans le journal revient.
  const journals = readJournals();
  if (!journals.length) return stored;
  const usable = journals.filter((j) => j.delta);
  absorbed = (unread ? usable : journals).map((j) => j.key);
  if (!usable.length) return stored;
  try {
    const whole = usable.reduce((w, j) => patch(w, j.delta), parts(stored));
    if (isEmptyWorkspace(whole)) return stored;
    bootLoadedValid = bootLoadedValid || !unread;
    return { ...whole, savedAt: Math.max(stored?.savedAt || 0, ...usable.map((j) => j.at || 0)) };
  } catch (err) {
    console.warn('Journal illisible', err);
    return stored;
  }
};

/** Ce que contient le stockage, écrit par un autre onglet ; null si illisible. */
const readOther = async (raw) => (isPointer(raw) ? overflow.get(storageKey()) : JSON.parse(raw));

/**
 * Prévient l'application quand un autre onglet a enregistré. `getLive()` rend l'état courant, `apply(état)`
 * reçoit la réunion des deux. Rend de quoi arrêter.
 */
export const followOtherTabs = (getLive, apply) => {
  const check = async () => {
    const raw = readRaw(storageKey());
    if (unread || !raw || known.key !== storageKey() || raw === known.raw) return;
    let theirs;
    try {
      theirs = await readOther(raw);
    } catch {
      return;
    }
    if (!unwrapWorkspace(theirs)) return;
    if (readRaw(storageKey()) !== raw) {
      check(); // écrit de nouveau pendant la lecture
      return;
    }
    const live = getLive();
    const whole = reunite(live, theirs, theirs.seen);
    known = { key: storageKey(), raw, base: parts(theirs), seen: seenIn(theirs) };
    if (latest) writeJournal(whole);
    apply(whole);
  };
  const onStorage = (e) => {
    if (e.key === storageKey() && e.newValue) check();
  };
  listener = apply;
  window.addEventListener('storage', onStorage);
  return () => {
    listener = null;
    window.removeEventListener('storage', onStorage);
  };
};

// Ecriture : try/catch quota + copie de secours de l'etat precedent.
// Renvoie null si la sauvegarde a ete refusee (vide suspecte, trop gros, quota).
export const saveWorkspace = async (data) => {
  sequence += 1;
  const mine = sequence;
  if (unread) {
    // Une panne passagère ne doit pas bloquer toute la séance : le travail va au journal, et dès que le
    // stockage répond, il est réuni avec les cahiers retrouvés.
    writeJournal(data);
    if (!isPointer(readRaw(storageKey())) || !unwrapWorkspace(await overflow.get(storageKey()))) return null;
    if (unread) {
      unread = false;
      problem = null;
      bootLoadedValid = true;
      known = { ...known, raw: null };
    }
    if (mine !== sequence) return wrapWorkspace(data);
  }

  const shared = known.key === storageKey();
  if (shared) latest = data;
  const stored = readRaw(storageKey());
  const { base } = known;
  if (shared && stored && stored === known.raw && base.folders === data.folders && base.notebooks === data.notebooks && base.trash === data.trash) {
    return wrapWorkspace(data); // déjà enregistré tel quel
  }

  // Un autre onglet a écrit depuis : on réunit, on n'écrase pas.
  let other = null;
  if (shared && stored && stored !== known.raw) {
    if (isPointer(stored)) return saveApart(data, mine);
    try {
      other = JSON.parse(stored);
    } catch {
      other = null;
    }
    if (!unwrapWorkspace(other)) other = null;
  }
  const whole = other ? reunite(data, other, other.seen) : data;
  const seen = nextSeen(seenIn(other));
  const payload = { ...wrapWorkspace(whole), seen };
  const raw = JSON.stringify(payload);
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
    if (writeRaw(storageKey(), raw)) {
      // Copie de secours = etat precedent (celui d'avant cette ecriture).
      // S'il n'y a pas encore de secours, on y met l'etat courant.
      const keep = stored && stored !== raw && !isPointer(stored) ? stored : null;
      if (keep) writeRaw(backupKey(), keep);
      else if (!readRaw(backupKey())) writeRaw(backupKey(), raw);
      currentSize = 0;
      bootLoadedValid = true;
      settle(raw, data, whole, seen);
      return payload;
    }
    if (!hasOverflow()) {
      notifyStorageFull({ reason: 'quota', key: storageKey() });
      return null;
    }
  }
  return saveApart(data, mine, other ? null : { payload, size: raw.length });
};

/** Après une écriture : base commune à jour, et l'application apprend ce qui venait d'un autre onglet. */
const settle = (raw, data, whole, seen) => {
  if (whole !== data && latest === data) latest = whole;
  remember(raw, whole, seen);
  if (whole !== data) listener?.(whole, data);
};

// Trop gros pour localStorage : rangé dans IndexedDB, avec l'etat precedent en secours. Le journal, lui, est
// écrit avant toute attente : une fermeture au milieu ne perd rien.
const saveApart = async (data, mine, ready = null) => {
  writeJournal(data);
  return locked(async () => {
    if (mine !== sequence) return wrapWorkspace(data); // une ecriture plus recente a pris le relais
    const [main, spare] = [storageKey(), backupKey()];
    const stored = readRaw(main);
    let other = null;
    if (known.key === main && stored && stored !== known.raw) {
      other = await readOther(stored).catch(() => null);
      if (!unwrapWorkspace(other)) other = null;
    }
    if (mine !== sequence) return wrapWorkspace(data);
    const whole = other ? reunite(data, other, other.seen) : data;
    const made = !other && ready ? ready : { payload: { ...wrapWorkspace(whole), seen: nextSeen(seenIn(other)) } };
    const { payload } = made;
    const { seen } = payload;
    const size = made.size || JSON.stringify(payload).length;
    if (size > limit()) {
      notifyStorageFull({ reason: 'too-large', size, limit: limit() });
      return null;
    }
    if (previousApart) await overflow.set(spare, previousApart);
    if (!(await overflow.set(main, payload))) {
      notifyStorageFull({ reason: 'quota' });
      return null;
    }
    previousApart = payload;
    const pointer = JSON.stringify({ version: 3, apart: true, savedAt: payload.savedAt, by: `${TAB}.${turn}` });
    // Un petit état écrit pendant l'attente est plus récent : il reste, sauf s'il n'existe plus.
    if (mine !== sequence && readRaw(main) !== stored) return payload;
    if (!writeRaw(main, pointer)) {
      // Plus de place même pour le renvoi : la copie de secours de localStorage la rend.
      drop(spare);
      if (!writeRaw(main, pointer)) {
        notifyStorageFull({ reason: 'quota' });
        return null;
      }
    }
    currentSize = size;
    bootLoadedValid = true;
    settle(pointer, data, whole, seen);
    return payload;
  });
};

/** Taille estimee du JSON workspace (octets). */
export const estimateWorkspaceBytes = (data) => JSON.stringify(wrapWorkspace(data)).length;

/** Taille actuelle de la copie primaire stockee (octets). */
export const getStoredWorkspaceBytes = () => currentSize || readRaw(storageKey())?.length || 0;

/** Vrai si ajouter `additionalBytes` depasserait le plafond local. */
export const wouldExceedWorkspaceLimit = (additionalBytes) =>
  getStoredWorkspaceBytes() + additionalBytes > limit();

export const getStorageLabel = () => 'Navigateur (local)';
