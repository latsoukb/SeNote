/** État du Pomodoro : gardé sur l'appareil, propre à chaque compte, partagé par tous les écrans. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { scopedKey } from '../accountScope';
import { addMinute, advance, emptyState, pause, resume, sanitizeState, skip, stop } from './engine';

const BASE_KEY = 'senote-pomodoro-v1';
const listeners = new Set();
const endListeners = new Set();
let cache = null; // { key, state }

const read = (key) => {
  try {
    return sanitizeState(JSON.parse(localStorage.getItem(key)));
  } catch {
    return emptyState();
  }
};

export const getState = () => {
  const key = scopedKey(BASE_KEY);
  if (cache?.key !== key) cache = { key, state: read(key) };
  return cache.state;
};

const commit = (state) => {
  if (state === getState()) return;
  cache = { key: cache.key, state };
  try {
    localStorage.setItem(cache.key, JSON.stringify(state));
  } catch {
    /* stockage plein : la session continue en mémoire */
  }
  listeners.forEach((fn) => fn());
};

/** Les commandes visent la phase affichée : si elle vient de finir, elles ne s'appliquent pas à la suivante. */
const CONTROLS = new Set([pause, resume, addMinute, skip, stop]);

/** Applique une action du moteur, après avoir rattrapé les fins de phase échues. */
export const dispatch = (action, now = Date.now()) => {
  const { state, events } = advance(getState(), now);
  const ignored = !action || (events.length && CONTROLS.has(action));
  commit(ignored ? state : action(state, now));
  if (events.length) endListeners.forEach((fn) => fn(events));
};

export const tick = (now) => dispatch(null, now);

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** `fn(events)` à chaque fin de phase. */
export const onPhaseEnd = (fn) => {
  endListeners.add(fn);
  return () => endListeners.delete(fn);
};

/** Oublie la copie en mémoire (autre fenêtre, tests). */
export const reload = () => {
  cache = null;
  listeners.forEach((fn) => fn());
};

export const usePomodoro = () => useSyncExternalStore(subscribe, getState);

/** Heure courante, rafraîchie tant que `active` : uniquement pour l'affichage. */
export const useNow = (active) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
};

/* Cahier affiché en dernier : une session lancée ensuite lui est rattachée. */
let lastViewed = null;
export const rememberNotebook = (id) => {
  lastViewed = id;
};
export const lastViewedNotebook = () => lastViewed;
