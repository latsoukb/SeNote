/**
 * Accès unique à IndexedDB, pour toute l'application.
 *
 * Une connexion ouverte n'est pas éternelle : le navigateur peut la fermer de lui-même (données du site
 * nettoyées, place reprise, stockage redémarré, autre onglet qui met la base à jour). Garder une connexion
 * morte faisait échouer chaque opération jusqu'au rechargement de la page (« The database connection is
 * closing »). Ici, toute connexion fermée est oubliée, rouverte, et l'opération est rejouée.
 */
const RETRY_DELAYS = [0, 80, 300, 900];
const OPEN_TIMEOUT = 5000;
/** Pannes passagères : une connexion neuve suffit. Place insuffisante ou donnée refusée n'en font pas partie. */
const TRANSIENT = new Set(['InvalidStateError', 'AbortError', 'UnknownError', 'TransactionInactiveError', 'NotFoundError', 'VersionError', 'TimeoutError']);

/** Panne qui a résisté à tous les essais. Son message peut être montré tel quel ; le détail est dans `cause`. */
export class LocalDbError extends Error {
  constructor(cause) {
    super(
      cause?.name === 'QuotaExceededError'
        ? 'Il n’y a plus assez de place sur cet appareil.'
        : 'L’enregistrement sur cet appareil ne répond pas. Ferme SeNote, puis rouvre-le.'
    );
    this.name = 'LocalDbError';
    this.cause = cause;
  }
}

const named = (name, message) => Object.assign(new Error(message), { name });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Connexions en cours ou ouvertes : nom de base → promesse. */
const connections = new Map();
const forget = (name, connection) => {
  if (connections.get(name) === connection) connections.delete(name);
};

const request = (name, version, stores) =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(named('NotSupportedError', 'IndexedDB indisponible'));
      return;
    }
    const req = version ? indexedDB.open(name, version) : indexedDB.open(name);
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      reject(named('TimeoutError', 'Ouverture sans réponse'));
    }, OPEN_TIMEOUT);
    req.onupgradeneeded = () => stores.forEach((s) => req.result.objectStoreNames.contains(s) || req.result.createObjectStore(s));
    req.onsuccess = () => {
      clearTimeout(timer);
      if (late) req.result.close();
      else resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error || named('UnknownError', 'Ouverture impossible'));
    };
  });

const openFresh = async (name, version, stores) => {
  let db;
  try {
    db = await request(name, version, stores);
  } catch (e) {
    // Un onglet plus récent a déjà fait évoluer la base : on la prend telle qu'elle est.
    if (e?.name !== 'VersionError') throw e;
    db = await request(name, undefined, stores);
  }
  if (stores.every((s) => db.objectStoreNames.contains(s))) return db;
  const next = db.version + 1;
  db.close();
  return request(name, next, stores);
};

const connect = (name, version, stores) => {
  const known = connections.get(name);
  if (known) return known;
  const connection = openFresh(name, version, stores).then((db) => {
    // Un autre onglet veut mettre à jour ou effacer la base : on lui laisse la place, on rouvrira au besoin.
    db.onversionchange = () => {
      forget(name, connection);
      db.close();
    };
    db.onclose = () => forget(name, connection);
    return db;
  });
  connections.set(name, connection);
  connection.catch(() => forget(name, connection));
  return connection;
};

const once = (db, store, mode, action) =>
  new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    let result;
    let failure = null;
    t.oncomplete = () => (failure ? reject(failure) : resolve(result));
    t.onerror = () => reject(t.error || failure || named('AbortError', 'Transaction annulée'));
    t.onabort = () => reject(t.error || failure || named('AbortError', 'Transaction annulée'));
    const fail = (e) => {
      failure = e;
      try {
        t.abort();
      } catch {
        reject(e);
      }
    };
    try {
      Promise.resolve(action(t.objectStore(store))).then((r) => {
        result = r;
      }, fail);
    } catch (e) {
      fail(e);
    }
  });

/**
 * Exécute `action(store)` dans une transaction. Elle peut être rejouée en entier : elle doit donner
 * le même résultat deux fois (écrire ou effacer sous des clés déjà choisies).
 */
export const runLocal = async ({ name, version, stores }, store, mode, action) => {
  for (let attempt = 0; ; attempt += 1) {
    let connection;
    try {
      connection = connect(name, version, stores);
      return await once(await connection, store, mode, action);
    } catch (e) {
      if (!TRANSIENT.has(e?.name) || attempt === RETRY_DELAYS.length) throw new LocalDbError(e);
      forget(name, connection);
      connection.then((db) => db.close()).catch(() => {});
      await wait(RETRY_DELAYS[attempt]);
    }
  }
};

export const deleteLocal = async (name) => {
  const connection = connections.get(name);
  connections.delete(name);
  await connection?.then((db) => db.close()).catch(() => {});
  if (typeof indexedDB === 'undefined') return;
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
};
