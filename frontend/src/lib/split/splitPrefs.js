/**
 * Préférences du Split (document ou vidéo à côté du cahier), gardées sur l'appareil :
 * proportion, côté, disposition (accroché, flottant, rangé), et position de lecture de chaque document.
 */
const KEY = 'senote-split-v2';

export const DEFAULT_PROPORTION = 0.4;
export const MIN_PROPORTION = 0.25;
export const MAX_PROPORTION = 0.75;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
const MAX_RECENTS = 8;

export const VIEWS = ['docked', 'floating', 'tab'];

export const clampProportion = (p) =>
  Number.isFinite(p) ? Math.min(MAX_PROPORTION, Math.max(MIN_PROPORTION, p)) : DEFAULT_PROPORTION;

export const clampZoom = (z) => (Number.isFinite(z) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) : 1);

export const clampPage = (page, count) => (count > 0 ? Math.min(Math.max(0, Math.round(page) || 0), count - 1) : 0);

const defaults = () => ({
  proportion: DEFAULT_PROPORTION,
  swapped: false, // faux : document à gauche, cahier à droite
  mode: 'continuous', // continuous | single
  view: 'docked', // docked : côte à côte · floating : fenêtre · tab : rangé sur un bord
  float: null, // { x, y, w, h } quand view = floating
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
      view: VIEWS.includes(raw.view) ? raw.view : 'docked',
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
  const entry = { id: doc.id, titre: doc.titre, fichier: doc.fichier, pages: doc.pages, matiere: doc.matiere };
  return [entry, ...(recents || []).filter((d) => d.id !== doc.id)].slice(0, MAX_RECENTS);
};
