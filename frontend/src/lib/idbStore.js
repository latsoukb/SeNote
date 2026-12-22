/** Petit magasin clé → valeur dans IndexedDB. Toute panne rend `undefined` : l'appelant s'en passe. */
export const createStore = (dbName) => {
  const NAME = 'valeurs';
  let opened = null;
  const run = async (mode, action) => {
    try {
      if (!opened) {
        opened = new Promise((resolve, reject) => {
          const req = indexedDB.open(dbName, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(NAME);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      }
      const db = await opened;
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(NAME, mode);
        const req = action(tx.objectStore(NAME));
        tx.oncomplete = () => resolve(mode === 'readonly' ? req.result : true);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch {
      opened = null;
      return undefined;
    }
  };
  return {
    get: (key) => run('readonly', (s) => s.get(key)),
    /** Vrai si la valeur est bien enregistrée. */
    set: (key, value) => run('readwrite', (s) => s.put(value, key)),
    remove: (key) => run('readwrite', (s) => s.delete(key)),
  };
};
