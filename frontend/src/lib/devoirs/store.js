/**
 * La liste des devoirs du compte, partagée par la barre latérale, l'agenda et la rubrique Devoirs.
 * La dernière copie reste sur l'appareil pour s'afficher hors ligne.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { listDevoirs } from './api';

const EMPTY = { userId: null, data: null, offset: 0, status: 'none' };
let state = EMPTY;
const listeners = new Set();
const set = (next) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const key = (userId) => `senote-devoirs:${userId}`;
const cached = (userId) => {
  try {
    return JSON.parse(localStorage.getItem(key(userId)) || 'null');
  } catch {
    return null;
  }
};

export const setDevoirsUser = (userId) => {
  if (userId === state.userId) return;
  set(userId ? { userId, data: cached(userId), offset: 0, status: 'loading' } : EMPTY);
};

export const refreshDevoirs = async () => {
  const { userId } = state;
  if (!userId) return null;
  try {
    const data = await listDevoirs();
    if (state.userId !== userId) return null;
    try {
      localStorage.setItem(key(userId), JSON.stringify(data));
    } catch {
      /* sans copie locale : relu au prochain lancement */
    }
    // L'horloge de la tablette peut être fausse : le compte à rebours suit celle du serveur.
    set({ userId, data, offset: Date.parse(data.now) - Date.now(), status: 'ready' });
    return data;
  } catch {
    if (state.userId === userId) set({ ...state, status: 'unavailable' });
    return null;
  }
};

export const useDevoirs = () => useSyncExternalStore(subscribe, () => state);

/** L'heure du serveur, rafraîchie toutes les 30 secondes. */
export const useNow = () => {
  const { offset } = useDevoirs();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now + offset;
};
