import { createStore } from './idbStore';
import { LocalDbError, deleteLocal, runLocal } from './localDb';
import { userMessage } from './userMessage';
import { withFreshVersion } from './freshVersion';

/** IndexedDB réduit à l'essentiel, avec les pannes d'un vrai navigateur. */
const named = (name, message = name) => Object.assign(new Error(message), { name });
const fakeIndexedDb = () => {
  const bases = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const env = { opened: 0, live: [], failOpen: [], abortNext: 0, failPut: null, bases };
  const connection = (name) => {
    const base = bases.get(name);
    const db = {
      name, version: base.version, closed: false,
      objectStoreNames: { contains: (s) => base.stores.has(s) },
      createObjectStore: (s) => base.stores.set(s, new Map()),
      close() { db.closed = true; },
      transaction(store) {
        if (db.closed) throw named('InvalidStateError', "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.");
        if (!base.stores.has(store)) throw named('NotFoundError');
        const data = base.stores.get(store);
        const t = { error: null, abort() { t.dead = true; later(() => t.onabort?.()); } };
        const draft = new Map(data);
        const req = (result) => { const r = { result }; later(() => !t.dead && r.onsuccess?.()); return r; };
        t.objectStore = () => ({
          get: (k) => req(draft.get(k)), getAllKeys: () => req([...draft.keys()]), count: () => req(draft.size),
          put: (v, k) => { if (env.failPut) throw env.failPut; draft.set(k, v); return req(k); }, delete: (k) => { draft.delete(k); return req(); },
        });
        setTimeout(() => {
          if (t.dead) return;
          if (env.abortNext > 0) { env.abortNext -= 1; t.onabort?.(); return; }
          base.stores.set(store, draft); t.oncomplete?.();
        }, 5);
        return t;
      },
    };
    env.live.push(db);
    return db;
  };
  env.api = {
    open(name, version) {
      const r = {}; env.opened += 1;
      later(() => {
        const error = env.failOpen.shift();
        if (error === 'jamais') return;
        if (error) { r.error = error; r.onerror?.(); return; }
        const base = bases.get(name) ?? { version: 0, stores: new Map() };
        if (version && version < base.version) { r.error = named('VersionError'); r.onerror?.(); return; }
        const upgrade = (version ?? (base.version || 1)) > base.version;
        if (upgrade) base.version = version ?? 1;
        bases.set(name, base); r.result = connection(name);
        if (upgrade) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
    deleteDatabase(name) { const r = {}; bases.delete(name); later(() => r.onsuccess?.()); return r; },
  };
  return env;
};

let env;
let n = 0;
let store;
beforeEach(() => { env = fakeIndexedDb(); global.indexedDB = env.api; n += 1; store = createStore(`base-${n}`); jest.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { delete global.indexedDB; jest.restoreAllMocks(); });

describe('connexion fermée', () => {
  test('sans évènement (cause de la panne) : rouverte, opération rejouée, rien de perdu', async () => {
    expect(await store.set('a', 1)).toBe(true);
    for (let i = 0; i < 10; i += 1) {
      env.live.forEach((db) => db.close());
      expect(await store.set(`k${i}`, i)).toBe(true);
      env.live.forEach((db) => db.close());
      expect(await store.get(`k${i}`)).toBe(i);
    }
    expect(await store.get('a')).toBe(1);
  });
  test('évènement close, ou mise à jour depuis un autre onglet : connexion rendue puis rouverte', async () => {
    await store.set('a', 1);
    const [first] = env.live;
    first.onversionchange();
    expect(first.closed).toBe(true);
    expect(await store.get('a')).toBe(1);
    env.live[1].closed = true; env.live[1].onclose();
    expect(await store.get('a')).toBe(1);
    expect(env.opened).toBe(3);
  });
  test('connexion réutilisée tant qu’elle est vivante, même pour des appels simultanés', async () => {
    await Promise.all([store.set('a', 1), store.set('b', 2), store.get('a')]);
    await store.get('b');
    expect(env.opened).toBe(1);
  });
  test('fermée pour tous en même temps : chaque appel aboutit', async () => {
    await store.set('a', 1);
    env.live[0].close();
    expect(await Promise.all([1, 2, 3, 4].map((i) => store.set(i, i)))).toEqual([true, true, true, true]);
  });
});

describe('autres pannes', () => {
  test('transaction interrompue et ouverture en échec : réessayées', async () => {
    env.abortNext = 2;
    expect(await store.set('a', 1)).toBe(true);
    env.live.forEach((db) => db.close());
    env.failOpen = [named('UnknownError'), named('AbortError')];
    expect(await store.get('a')).toBe(1);
  });
  test('base plus récente, ou sans la table attendue', async () => {
    env.bases.set('neuve', { version: 7, stores: new Map([['valeurs', new Map([['x', 5]])]]) });
    expect(await createStore('neuve').get('x')).toBe(5);
    env.bases.set('incomplete', { version: 3, stores: new Map() });
    expect(await createStore('incomplete').set('x', 6)).toBe(true);
    expect(await createStore('incomplete').get('x')).toBe(6);
  });
  test('place insuffisante : aucun nouvel essai, message clair', async () => {
    env.failPut = named('QuotaExceededError', 'Encountered full disk');
    const base = { name: 'pleine', version: 1, stores: ['valeurs'] };
    const error = await runLocal(base, 'valeurs', 'readwrite', (s) => s.put(1, 'a')).catch((e) => e);
    expect(error).toBeInstanceOf(LocalDbError);
    expect(error.message).toBe('Il n’y a plus assez de place sur cet appareil.');
    expect(env.opened).toBe(1);
  });
  test('panne qui dure : erreur sans jargon, puis tout remarche', async () => {
    env.failOpen = Array(5).fill(named('UnknownError', 'Internal error opening backing store'));
    const base = { name: 'tenace', version: 1, stores: ['valeurs'] };
    const error = await runLocal(base, 'valeurs', 'readwrite', (s) => s.put(1, 'a')).catch((e) => e);
    expect(userMessage(error)).toBe('L’enregistrement sur cet appareil ne répond pas. Ferme SeNote, puis rouvre-le.');
    expect(await runLocal(base, 'valeurs', 'readwrite', () => 'ok')).toBe('ok');
  });
  test('effacer la base puis la réutiliser ; sans IndexedDB, rien ne casse', async () => {
    await store.set('a', 1); await deleteLocal(`base-${n}`);
    expect(await store.get('a')).toBeUndefined();
    delete global.indexedDB;
    expect(await createStore('absente').get('a')).toBeUndefined();
  });
});

test.each([
  [named('InvalidStateError', "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing."), 'secours'],
  [new TypeError('Failed to fetch'), 'secours'], [named('ChunkLoadError', 'Loading chunk 12 failed.'), 'secours'], [named('InvalidPDFException', 'Invalid PDF structure'), 'secours'],
  [new Error('Unexpected end of JSON input'), 'secours'], [new Error(''), 'secours'], [undefined, 'secours'],
  [new Error('Plus assez de place sur la tablette : supprime des documents importés avant.'), 'Plus assez de place sur la tablette : supprime des documents importés avant.'],
  [new Error('Pas de connexion : le sujet ne peut pas être téléchargé.'), 'Pas de connexion : le sujet ne peut pas être téléchargé.'],
])('message montré pour %s', (error, want) => expect(userMessage(error, 'secours')).toBe(want));

describe('mise à jour pendant qu’un onglet est ouvert', () => {
  const missing = () => Promise.reject(named('ChunkLoadError', 'Loading chunk 12 failed.'));
  beforeEach(() => sessionStorage.clear());
  test('morceau disparu et nouvelle version en ligne : une seule recharge, sans erreur', async () => {
    const reload = jest.fn();
    const options = { served: async () => 'main.b.js', running: () => 'main.a.js', reload, delay: 0 };
    const failed = jest.fn();
    withFreshVersion(missing, options)(12).catch(failed);
    await new Promise((r) => setTimeout(r, 30));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
    await expect(withFreshVersion(missing, options)(12)).rejects.toThrow();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  test('simple coupure : second essai ; hors ligne ou même version : pas de recharge', async () => {
    const reload = jest.fn();
    const flaky = jest.fn().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue('code');
    expect(await withFreshVersion(flaky, { reload, delay: 0 })(1)).toBe('code');
    await expect(withFreshVersion(missing, { served: async () => null, running: () => 'main.a.js', reload, delay: 0 })(1)).rejects.toThrow();
    await expect(withFreshVersion(missing, { served: async () => 'main.a.js', running: () => 'main.a.js', reload, delay: 0 })(1)).rejects.toThrow();
    // Épreuve ou trait en cours : on ne dérange pas.
    await expect(withFreshVersion(missing, { served: async () => 'main.c.js', running: () => 'main.a.js', busy: () => true, reload, delay: 0 })(1)).rejects.toThrow();
    expect(reload).not.toHaveBeenCalled();
  });
});
