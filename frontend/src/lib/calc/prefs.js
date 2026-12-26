/** Préférences de la calculatrice (couleur, unité, format, position), gardées sur cet appareil. */
import { MAX_SCALE, MIN_SCALE } from './layout';
import { UNITS } from './math';

const KEY = 'senote-calc-prefs';

/** Les quatre coques. Leurs couleurs exactes sont dans calculator.css (data-shell). */
export const SHELLS = [
  { id: 'noir', label: 'Noir' },
  { id: 'turquoise', label: 'Turquoise' },
  { id: 'rose', label: 'Rose' },
  { id: 'bleu', label: 'Bleu' },
];
/** Couleurs d'avant la 1.94, ramenées à la coque la plus proche. */
const OLD_SHELLS = { ardoise: 'noir', vert: 'turquoise', bordeaux: 'rose', violet: 'rose' };

export const MODE_IDS = ['COMP', 'CMPLX', 'STAT', 'BASE', 'EQN', 'MATRIX', 'TABLE', 'VECTOR', 'INEQ', 'VERIF', 'DIST'];

/** Réglage d'affichage : norm1, norm2, fix0…fix9, sci0…sci9, eng, dms. null si inconnu. */
export const parseFormat = (id) => {
  if (id === 'norm1') return { mode: 'norm', digits: 10, small: 1e-2 };
  if (id === 'norm2') return { mode: 'norm', digits: 10 };
  if (id === 'eng') return { mode: 'eng', digits: 10 };
  if (id === 'dms') return { mode: 'dms', digits: 10 };
  const m = /^(fix|sci)([0-9])$/.exec(id ?? '');
  if (!m) return null;
  // Sci 0 désigne dix chiffres.
  return { mode: m[1], digits: m[1] === 'sci' && m[2] === '0' ? 10 : Number(m[2]) };
};

export const DEFAULT_PREFS = {
  x: null,
  y: null,
  palette: 'noir',
  unit: 'DEG',
  format: 'norm2',
  mode: 'COMP',
  io: 'math',
  fracMode: 'd/c',
  scale: 1,
};

/** Ne garde que des valeurs connues : une préférence corrompue ne casse pas la calculatrice. */
export const sanitizePrefs = (raw) => {
  const p = raw && typeof raw === 'object' ? raw : {};
  const num = (v) => (Number.isFinite(v) ? Math.round(v) : null);
  const shell = OLD_SHELLS[p.palette] ?? p.palette;
  return {
    x: num(p.x),
    y: num(p.y),
    palette: SHELLS.some((c) => c.id === shell) ? shell : DEFAULT_PREFS.palette,
    unit: UNITS.includes(p.unit) ? p.unit : DEFAULT_PREFS.unit,
    format: p.format === 'eng3' ? 'eng' : parseFormat(p.format) ? p.format : DEFAULT_PREFS.format,
    mode: MODE_IDS.includes(p.mode) ? p.mode : DEFAULT_PREFS.mode,
    io: p.io === 'line' ? 'line' : 'math',
    fracMode: p.fracMode === 'ab/c' ? 'ab/c' : 'd/c',
    scale: Number.isFinite(p.scale) && p.scale >= MIN_SCALE && p.scale <= MAX_SCALE ? p.scale : 1,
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

/**
 * Garde la calculatrice dans la zone visible. Quand elle est plus grande que l'écran (téléphone
 * couché), elle peut glisser au-delà d'un bord, mais jamais laisser de vide de l'autre côté.
 */
export const clampPosition = (pos, size, viewport) => {
  const axis = (v, len, view) => Math.min(Math.max(Math.min(0, view - len), v), Math.max(0, view - len));
  return { x: axis(pos.x, size.width, viewport.width), y: axis(pos.y, size.height, viewport.height) };
};
