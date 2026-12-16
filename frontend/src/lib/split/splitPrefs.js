/**
 * Préférences du mode Split (document de référence à côté du cahier), gardées sur la tablette :
 * proportion, côtés, fenêtre flottante, et position de lecture de chaque document.
 */
const KEY = 'senote-split-v1';

export const DEFAULT_PROPORTION = 0.4;
export const MIN_PROPORTION = 0.25;
export const MAX_PROPORTION = 0.75;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
const MAX_RECENTS = 8;

export const clampProportion = (p) =>
  Number.isFinite(p) ? Math.min(MAX_PROPORTION, Math.max(MIN_PROPORTION, p)) : DEFAULT_PROPORTION;

export const clampZoom = (z) => (Number.isFinite(z) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) : 1);

export const clampPage = (page, count) => (count > 0 ? Math.min(Math.max(0, Math.round(page) || 0), count - 1) : 0);

const defaults = () => ({
  proportion: DEFAULT_PROPORTION,
  swapped: false, // faux : document à gauche, cahier à droite
  mode: 'continuous', // continuous | single
  pip: null, // { x, y, w, h, dock: null | 'left' | 'right' }
  positions: {}, // { [documentId]: { page, zoom } }
  recents: [], // documents rouverts d'un toucher
});

export const loadSplitPrefs = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return defaults();
    return {
      ...defaults(),
      ...raw,
      proportion: clampProportion(raw.proportion),
      mode: raw.mode === 'single' ? 'single' : 'continuous',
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
  const entry = { id: doc.id, titre: doc.titre, fichier: doc.fichier, pages: doc.pages, matiere: doc.matiere };
  return [entry, ...(recents || []).filter((d) => d.id !== doc.id)].slice(0, MAX_RECENTS);
};

/** Fenêtre flottante : taille et position qui tiennent dans l'écran. */
export const MIN_PIP_W = 180;
export const MIN_PIP_H = 220;

export const defaultPip = (vw, vh) => {
  const w = Math.round(Math.min(340, Math.max(MIN_PIP_W, vw * 0.62)));
  const h = Math.round(Math.min(vh * 0.6, w * 1.35));
  return { x: Math.max(8, vw - w - 12), y: Math.max(8, vh - h - 12), w, h, dock: null };
};

export const clampPip = (pip, vw, vh) => {
  const w = Math.min(Math.max(pip.w, MIN_PIP_W), Math.max(MIN_PIP_W, vw - 16));
  const h = Math.min(Math.max(pip.h, MIN_PIP_H), Math.max(MIN_PIP_H, vh - 16));
  return {
    ...pip,
    w,
    h,
    x: Math.min(Math.max(pip.x, 8), Math.max(8, vw - w - 8)),
    y: Math.min(Math.max(pip.y, 8), Math.max(8, vh - h - 8)),
  };
};
