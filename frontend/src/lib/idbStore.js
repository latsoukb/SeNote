import { runLocal } from './localDb';

/** Petit magasin clé → valeur dans IndexedDB. Une panne qui dure rend `undefined` : l'appelant s'en passe. */
export const createStore = (dbName) => {
  const NAME = 'valeurs';
  const db = { name: dbName, version: 1, stores: [NAME] };
  const run = async (mode, action) => {
    try {
      return await runLocal(db, NAME, mode, action);
    } catch (e) {
      console.warn('Base locale', dbName, e.cause);
      return undefined;
    }
  };
  const write = async (action) => run('readwrite', (s) => { action(s); return true; });
  return {
    get: (key) => run('readonly', (s) => new Promise((resolve, reject) => {
      const req = s.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    })),
    keys: () => run('readonly', (s) => new Promise((resolve, reject) => {
      const req = s.getAllKeys();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    })),
    /** Vrai si la valeur est bien enregistrée. */
    set: (key, value) => write((s) => s.put(value, key)),
    remove: (key) => write((s) => s.delete(key)),
  };
};
