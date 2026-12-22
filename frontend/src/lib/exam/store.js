/** Examen en cours et historique des résultats, propres au compte. */
import { useEffect, useState } from 'react';
import { scopedKey } from '../accountScope';

const SESSION = () => scopedKey('senote-exam');
const HISTORY = () => scopedKey('senote-exam-history');
const EVENT = 'senote:exam';
const MAX_HISTORY = 50;

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(EVENT));
  return true;
};

export const loadSession = () => {
  const s = read(SESSION());
  return s?.id && s.notebookId && Number.isFinite(s.endsAt) ? s : null;
};
export const saveSession = (session) => write(SESSION(), session);
export const clearSession = () => write(SESSION(), null);

export const loadHistory = () => {
  const h = read(HISTORY());
  return Array.isArray(h) ? h.filter((r) => r?.id && r.titre) : [];
};
export const addResult = (result) => write(HISTORY(), [result, ...loadHistory().filter((r) => r.id !== result.id)].slice(0, MAX_HISTORY));
export const updateResult = (id, patch) => write(HISTORY(), loadHistory().map((r) => (r.id === id ? { ...r, ...patch } : r)));
export const removeResult = (id) => write(HISTORY(), loadHistory().filter((r) => r.id !== id));

export const remainingMs = (session, now = Date.now()) => Math.max(0, (session?.endsAt || 0) - now);

export const formatClock = (ms) => {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

export const formatDuration = (min) =>
  min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`;

const useStored = (load) => {
  const [value, setValue] = useState(load);
  useEffect(() => {
    const update = () => setValue(load());
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, [load]);
  return value;
};
export const useExamSession = () => useStored(loadSession);
export const useExamHistory = () => useStored(loadHistory);
