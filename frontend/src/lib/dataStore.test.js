/** Au-delà du plafond de localStorage, rien n'est refusé : l'état part dans IndexedDB. */
const mockDb = new Map();
jest.mock('./idbStore', () => ({
  createStore: () => ({
    get: async (k) => (mockDb.fail ? undefined : JSON.parse(mockDb.get(k) || 'null') || undefined),
    set: async (k, v) => (mockDb.set(k, JSON.stringify(v)), true),
    remove: async (k) => mockDb.delete(k),
  }),
}));

const load = () => {
  jest.resetModules();
  global.indexedDB = {};
  return require('./dataStore');
};
const ws = (size, ids = ['a']) => ({ folders: [], notebooks: [], trash: { pages: [], notebooks: ids.map((id) => ({ id, deletedAt: 1, text: 'x'.repeat(size) })) } });
const ids = (data) => data.trash.notebooks.map((n) => n.id);

beforeEach(() => {
  localStorage.clear();
  mockDb.clear();
  delete mockDb.fail;
});

test('un état trop gros pour localStorage est relu entier après redémarrage, puis redevient ordinaire', async () => {
  let store = load();
  await store.saveWorkspace(ws(10));
  await store.saveWorkspace(ws(900_000, ['a', 'b', 'c', 'd']));
  expect(JSON.parse(localStorage.getItem('senote-data-v3')).apart).toBe(true);
  expect(store.getStoredWorkspaceBytes()).toBeGreaterThan(3_000_000);
  store = load();
  expect(ids(await store.loadWorkspace())).toEqual(['a', 'b', 'c', 'd']);
  await store.saveWorkspace(ws(10, ['e']));
  store = load();
  expect(ids(await store.loadWorkspace())).toEqual(['e']);
});

test('état rangé à part illisible : rien n’est écrit par-dessus', async () => {
  let store = load();
  await store.saveWorkspace(ws(900_000, ['a', 'b', 'c']));
  const kept = localStorage.getItem('senote-data-v3');
  mockDb.fail = true;
  store = load();
  expect(await store.loadWorkspace()).toBeNull();
  expect(store.workspaceUnread()).toBe(true);
  expect(await store.saveWorkspace(ws(10, ['vide']))).toBeNull();
  expect(localStorage.getItem('senote-data-v3')).toBe(kept);
});

test('deux écritures rapprochées : la dernière gagne, grosse puis petite', async () => {
  const store = load();
  await Promise.all([store.saveWorkspace(ws(900_000, ['a', 'b', 'c'])), store.saveWorkspace(ws(10, ['z']))]);
  expect(ids(await load().loadWorkspace())).toEqual(['z']);
});
