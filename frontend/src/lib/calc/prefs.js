/** Préférences de la calculatrice (couleur, unité, format, position), gardées sur cet appareil. */
import { UNITS } from './math';

const KEY = 'senote-calc-prefs';

export const PALETTES = [
  { id: 'ardoise', label: 'Ardoise', body: '#2b3139', accent: '#f5b84b' },
  { id: 'bleu', label: 'Bleu', body: '#1f3a5c', accent: '#8fd0ff' },
  { id: 'vert', label: 'Vert', body: '#1d4a32', accent: '#a7f0b8' },
  { id: 'bordeaux', label: 'Bordeaux', body: '#5a1f2a', accent: '#ffb3c1' },
  { id: 'violet', label: 'Violet', body: '#3b2a5c', accent: '#d7c2ff' },
];

export const FORMATS = [
  { id: 'norm', label: 'Norm', mode: 'norm', digits: 10 },
  { id: 'fix2', label: 'Fix 2', mode: 'fix', digits: 2 },
  { id: 'sci3', label: 'Sci 3', mode: 'sci', digits: 3 },
  { id: 'eng3', label: 'Eng 3', mode: 'eng', digits: 3 },
  { id: 'dms', label: '→DMS', mode: 'dms', digits: 10 },
];

export const DEFAULT_PREFS = {
  x: null,
  y: null,
  palette: 'ardoise',
  unit: 'DEG',
  format: 'norm',
  mode: 'COMP',
};

/** Ne garde que des valeurs connues : une préférence corrompue ne casse pas la calculatrice. */
export const sanitizePrefs = (raw) => {
  const p = raw && typeof raw === 'object' ? raw : {};
  const num = (v) => (Number.isFinite(v) ? Math.round(v) : null);
  return {
    x: num(p.x),
    y: num(p.y),
    palette: PALETTES.some((c) => c.id === p.palette) ? p.palette : DEFAULT_PREFS.palette,
    unit: UNITS.includes(p.unit) ? p.unit : DEFAULT_PREFS.unit,
    format: FORMATS.some((f) => f.id === p.format) ? p.format : DEFAULT_PREFS.format,
    mode: typeof p.mode === 'string' ? p.mode : DEFAULT_PREFS.mode,
  };
};

export const loadPrefs = (storage = globalThis.localStorage) => {
  try {
    return sanitizePrefs(JSON.parse(storage.getItem(KEY) ?? 'null'));
  } catch {
    return sanitizePrefs(null);
  }
};

export const savePrefs = (prefs, storage = globalThis.localStorage) => {
  try {
    storage.setItem(KEY, JSON.stringify(sanitizePrefs(prefs)));
  } catch {
    // Stockage plein ou désactivé : la calculatrice reste utilisable, sans mémoire d'une session à l'autre.
  }
};

/** Place la fenêtre entièrement dans la zone visible (utile après rotation ou petite fenêtre). */
export const clampPosition = (pos, size, viewport) => {
  const maxX = Math.max(0, viewport.width - size.width);
  const maxY = Math.max(0, viewport.height - size.height);
  return {
    x: Math.min(Math.max(0, pos.x), maxX),
    y: Math.min(Math.max(0, pos.y), maxY),
  };
};
