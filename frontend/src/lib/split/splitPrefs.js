/**
 * Préférences du document flottant, gardées sur l'appareil : place de la fenêtre et position de lecture
 * de chaque document.
 */
const KEY = 'senote-split-v2';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
const MAX_RECENTS = 8;

export const clampZoom = (z) => (Number.isFinite(z) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) : 1);

export const clampPage = (page, count) => (count > 0 ? Math.min(Math.max(0, Math.round(page) || 0), count - 1) : 0);

const defaults = () => ({
  mode: 'continuous', // continuous | single
  float: null, // { x, y, w, h } : la place de la fenêtre
  positions: {}, // { [documentId]: { page, zoom, rotation } }
  recents: [], // documents rouverts d'un toucher
});

export const loadSplitPrefs = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return defaults();
    return {
      ...defaults(),
      ...raw,
      mode: raw.mode === 'single' ? 'single' : 'continuous',
      float: raw.float && Number.isFinite(raw.float.x) ? raw.float : null,
      positions: raw.positions && typeof raw.positions === 'object' ? raw.positions : {},
      recents: Array.isArray(raw.recents) ? raw.recents : [],
    };
  } catch {
    return defaults();
  }
};

export const saveSplitPrefs = (prefs) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* stockage plein : le Split reste utilisable, les réglages ne sont juste pas gardés */
  }
};

/** Garde l'identité minimale d'un document pour le rouvrir plus tard. */
export const rememberDocument = (recents, doc) => {
  const entry = { id: doc.id, titre: doc.titre, fichier: doc.fichier, pages: doc.pages, matiere: doc.matiere, lien: doc.lien };
  return [entry, ...(recents || []).filter((d) => d.id !== doc.id)].slice(0, MAX_RECENTS);
};
