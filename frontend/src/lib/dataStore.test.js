/** Au-delà du plafond de localStorage, rien n'est refusé : l'état part dans IndexedDB. */
const mockDb = new Map();
jest.mock('./idbStore', () => ({
  createStore: () => ({
    get: async (k) => (mockDb.fail ? undefined : JSON.parse(mockDb.get(k) || 'null') || undefined),
    keys: async () => (mockDb.fail ? undefined : [...mockDb.keys()]),
    set: async (k, v) => (mockDb.freeze ? new Promise(() => {}) : (mockDb.set(k, JSON.stringify(v)), true)),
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

describe('fermetures brutales et deux onglets', () => {
  const nb = (id, strokes = [], pad = 0) => ({ id, title: id, updatedAt: 1, ...(pad ? { pad: 'x'.repeat(pad) } : {}), sections: [{ id: `s-${id}`, pages: [{ id: `p-${id}`, strokes: strokes.map((s) => ({ id: s, points: [{ x: 1, y: 1 }] })) }] }] });
  const lib = (...notebooks) => ({ folders: [], notebooks, trash: { notebooks: [], pages: [] } });
  const inks = (w, id = 'a') => w.notebooks.find((n) => n.id === id).sections[0].pages[0].strokes.map((s) => s.id);
  const write = (w, id, strokes) => ({ ...w, notebooks: w.notebooks.map((n) => (n.id === id ? { ...n, sections: [{ ...n.sections[0], pages: [{ ...n.sections[0].pages[0], strokes: strokes.map((s) => ({ id: s, points: [{ x: 1, y: 1 }] })) }] }] } : n)) });
  const open = async () => {
    const store = load();
    return { store, state: await store.loadWorkspace() };
  };
  const journals = () => Object.keys(localStorage).filter((k) => k.includes('.journal'));

  test('plantage en pleine écriture : le journal rend les traits, puis disparaît', async () => {
    const { store } = await open();
    const start = lib(nb('a', ['1']));
    await store.saveWorkspace(start);
    expect(store.writeJournal(write(start, 'a', ['1', '2', '3']))).toBe(true);
    expect(localStorage.getItem(journals()[0]).length).toBeLessThan(400);
    const next = await open(); // aucun enregistrement complet entre-temps
    expect(inks(next.state)).toEqual(['1', '2', '3']);
    await next.store.saveWorkspace(next.state);
    expect(journals()).toEqual([]);
    expect(inks((await open()).state)).toEqual(['1', '2', '3']);
  });

  test('plus de 2 Mo, fermeture sans attendre IndexedDB : le dernier trait revient', async () => {
    const { store } = await open();
    const start = lib(nb('a', ['1'], 2_500_000));
    await store.saveWorkspace(start);
    mockDb.freeze = true;
    store.saveWorkspace(write(start, 'a', ['1', '2'])); // la page meurt ici
    expect(journals()).toHaveLength(1);
    mockDb.freeze = false;
    expect(inks((await open()).state)).toEqual(['1', '2']);
  });

  test.each([['petit', 0], ['plus de 2 Mo', 2_500_000]])('deux onglets, %s : personne n’écrase personne', async (_, pad) => {
    const first = await open();
    const start = lib(nb('a', ['1'], pad));
    await first.store.saveWorkspace(start);
    const one = await open();
    const two = await open();
    await one.store.saveWorkspace({ ...one.state, notebooks: [nb('neuf'), ...write(one.state, 'a', ['1', '2']).notebooks] });
    const told = jest.fn();
    two.store.followOtherTabs(() => two.state, told);
    await two.store.saveWorkspace(write(two.state, 'a', ['1', '9']));
    const { state } = await open();
    expect(state.notebooks.map((n) => n.id).sort()).toEqual(['a', 'neuf']);
    expect(inks(state).sort()).toEqual(['1', '2', '9']);
    expect(told).toHaveBeenCalledTimes(1);
  });

  test('l’autre onglet reçoit l’écriture ; une suppression passe, un trait en cours reste', async () => {
    const first = await open();
    await first.store.saveWorkspace(lib(nb('a', ['1']), nb('b')));
    const one = await open();
    const two = await open();
    let live = write(two.state, 'a', ['1', '5']);
    const stop = two.store.followOtherTabs(() => live, (w) => { live = w; });
    await one.store.saveWorkspace({ ...one.state, notebooks: [one.state.notebooks[0]] });
    window.dispatchEvent(new StorageEvent('storage', { key: 'senote-data-v3', newValue: 'x' }));
    await new Promise((r) => setTimeout(r, 5));
    stop();
    expect(live.notebooks.map((n) => n.id)).toEqual(['a']);
    expect(inks(live)).toEqual(['1', '5']);
  });

  test('un onglet qui n’avait pas lu ma dernière écriture ne supprime rien', async () => {
    const one = await open();
    await one.store.saveWorkspace(lib(nb('a')));
    const older = localStorage.getItem('senote-data-v3');
    const mine = lib(nb('neuf'), nb('a'));
    await one.store.saveWorkspace(mine);
    localStorage.setItem('senote-data-v3', older); // course perdue
    await one.store.saveWorkspace({ ...mine, folders: [{ id: 'f', name: 'F' }] });
    expect((await open()).state.notebooks.map((n) => n.id).sort()).toEqual(['a', 'neuf']);
  });

  test('les deux copies abîmées : mises de côté, alerte, et rien n’est nettoyé', async () => {
    localStorage.setItem('senote-data-v3', '{"abîmé');
    localStorage.setItem('senote-data-v3.bak', '{');
    const heard = jest.fn();
    window.addEventListener('senote:storage-full', heard);
    const { store, state } = await open();
    store.announceLoadProblem();
    window.removeEventListener('senote:storage-full', heard);
    expect(state).toBeNull();
    expect(heard.mock.calls[0][0].detail.reason).toBe('damaged');
    expect([...mockDb.values()].some((v) => v.includes('abîmé'))).toBe(true);
    expect(store.workspaceUnread()).toBe(true);
    expect(await store.saveWorkspace(lib(nb('z')))).not.toBeNull();
  });

  test('localStorage plein mais IndexedDB disponible : enregistré, aucune alerte', async () => {
    const { store } = await open();
    const heard = jest.fn();
    window.addEventListener('senote:storage-full', heard);
    const real = Storage.prototype.setItem;
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(k, v) {
      if (v.length > 200) throw Object.assign(new Error('plein'), { name: 'QuotaExceededError' });
      return real.call(this, k, v);
    });
    expect(await store.saveWorkspace(lib(nb('a', ['1'])))).not.toBeNull();
    Storage.prototype.setItem.mockRestore();
    window.removeEventListener('senote:storage-full', heard);
    expect(heard).not.toHaveBeenCalled();
    expect(inks((await open()).state)).toEqual(['1']);
  });
});

describe('stockage à part qui ne répond pas, ou vidé par le navigateur', () => {
  const KEY = 'senote-data-v3';
  const pointer = JSON.stringify({ version: 3, apart: true, savedAt: 1 });
  const nb = (id) => ({ id, title: id, sections: [{ id: `s-${id}`, pages: [] }] });
  const workspace = (...ids) => ({ folders: [], notebooks: ids.map(nb), trash: { notebooks: [], pages: [] } });
  const open = async (overflow) => {
    jest.resetModules();
    jest.doMock('./idbStore', () => ({ createStore: () => overflow }));
    return require('./dataStore');
  };
  afterEach(() => jest.dontMock('./idbStore'));

  test('vidé : on repart (copie de secours comprise) et tout s’enregistre', async () => {
    localStorage.clear();
    localStorage.setItem(KEY, pointer);
    localStorage.setItem(`${KEY}.bak`, JSON.stringify({ version: 3, ...workspace('ancien') }));
    const store = await open({ get: async () => undefined, keys: async () => [], set: async () => true });
    expect((await store.loadWorkspace()).notebooks.map((n) => n.id)).toEqual(['ancien']);
    expect(store.storageBlocked()).toBe(false);
    expect(store.workspaceUnread()).toBe(true); // aucun ménage d'images pour autant
    expect(await store.saveWorkspace(workspace('ancien', 'devoir'))).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(KEY)).notebooks).toHaveLength(2);
  });

  test('en panne : le travail reste au journal d’une ouverture à l’autre, puis rejoint les cahiers', async () => {
    localStorage.clear();
    localStorage.setItem(KEY, pointer);
    let up = false;
    let kept = { version: 3, ...workspace('vieux') };
    const overflow = { get: async () => (up ? kept : undefined), keys: async () => (up ? [KEY] : undefined), set: async (_k, v) => { kept = v; return true; } };
    let store = await open(overflow);
    expect(await store.loadWorkspace()).toBeNull();
    expect(await store.saveWorkspace(workspace('devoir'))).toBeNull();
    store = await open(overflow);
    const back = await store.loadWorkspace();
    expect(back.notebooks.map((n) => n.id)).toEqual(['devoir']);
    let shown = null;
    const stop = store.followOtherTabs(() => back, (whole) => { shown = whole; });
    up = true;
    expect(await store.saveWorkspace(back)).toBeTruthy();
    stop();
    expect(shown.notebooks.map((n) => n.id).sort()).toEqual(['devoir', 'vieux']);
    expect(kept.notebooks.map((n) => n.id).sort()).toEqual(['devoir', 'vieux']);
    expect(Object.keys(localStorage).filter((k) => k.includes('.journal'))).toEqual([]);
  });
});
