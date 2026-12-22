import { storageKey } from './dataStore';
import { useEffect, useState } from 'react';
import { isLineStyle } from './lineStyle';

/**
 * Type de stylo et ses réglages (types de stylo, décisions 1 à 3).
 * Un seul type pour tout l'outil Stylo, mémorisé sur l'appareil.
 * Par défaut : Plume pour une nouvelle installation, Bille pour un élève qui
 * écrit déjà (préférences d'outils enregistrées ou traits dans ses cahiers). Le défaut est écrit dès
 * la première lecture, pour ne plus changer ensuite.
 */
const KEY = 'senote-pen-style';
const PRESSURE_SEEN_KEY = 'senote-pen-pressure-seen';
const EVENT = 'senote:pen-style';
const EXISTING_STUDENT_KEYS = ['senote-tool-colors', 'senote-tool-thickness'];

export const PEN_TYPES = [
  { id: 'plume', label: 'Plume' },
  { id: 'bille', label: 'Bille' },
  { id: 'pinceau', label: 'Pinceau' },
];

/** Réglages de départ de chaque type (curseurs de 0 à 1). */
const DEFAULT_SETTINGS = {
  plume: { finesse: 0.5, sensitivity: 0.6 },
  pinceau: { finesse: 0.4, sensitivity: 0.7 },
};

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v)));

/** Élève qui écrit déjà : préférences d'outils enregistrées, ou au moins un trait dans ses cahiers. */
const isExistingStudent = () => {
  try {
    if (EXISTING_STUDENT_KEYS.some((k) => localStorage.getItem(k) != null)) return true;
    // Un trait enregistré contient toujours "points" : inutile de lire tout le JSON.
    return (localStorage.getItem(storageKey()) || '').includes('"points"');
  } catch {
    return false;
  }
};

const sanitize = (raw) => {
  const type = PEN_TYPES.some((t) => t.id === raw?.type) ? raw.type : null;
  const settings = {};
  Object.keys(DEFAULT_SETTINGS).forEach((id) => {
    const s = raw?.settings?.[id] || {};
    settings[id] = {
      finesse: Number.isFinite(Number(s.finesse)) ? clamp01(s.finesse) : DEFAULT_SETTINGS[id].finesse,
      sensitivity: Number.isFinite(Number(s.sensitivity)) ? clamp01(s.sensitivity) : DEFAULT_SETTINGS[id].sensitivity,
    };
  });
  return { type, line: isLineStyle(raw?.line) ? raw.line : 'solid', settings };
};

const write = (style) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(style));
  } catch {
    /* réglage non mémorisé (stockage plein ou bloqué) */
  }
};

let cache = null;

export const loadPenStyle = () => {
  if (cache) return cache;
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  const style = sanitize(stored);
  if (!style.type) {
    style.type = isExistingStudent() ? 'bille' : 'plume';
    write(style);
  }
  cache = style;
  return style;
};

export const savePenStyle = (next) => {
  cache = sanitize(next);
  if (!cache.type) cache.type = 'bille';
  write(cache);
  window.dispatchEvent(new Event(EVENT));
};

/** Réglages à enregistrer dans un trait, ou null pour la Bille (rendu actuel). */
// (Les tirets et pointillés passent aussi par le rendu Bille : voir PageSheet.)
export const strokePenFor = (style) => {
  if (!style || style.type === 'bille') return null;
  const s = style.settings[style.type];
  return { type: style.type, finesse: s.finesse, sensitivity: s.sensitivity };
};

export const usePenStyle = () => {
  const [style, setStyle] = useState(loadPenStyle);
  useEffect(() => {
    const update = () => setStyle(loadPenStyle());
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return style;
};

/** Un stylet qui transmet la pression a-t-il déjà été vu sur cet appareil ? */
export const hasSeenPressure = () => {
  try {
    return localStorage.getItem(PRESSURE_SEEN_KEY) === 'true';
  } catch {
    return false;
  }
};

export const markPressureSeen = () => {
  if (hasSeenPressure()) return;
  try {
    localStorage.setItem(PRESSURE_SEEN_KEY, 'true');
  } catch {
    /* sans effet */
  }
  window.dispatchEvent(new Event(EVENT));
};
