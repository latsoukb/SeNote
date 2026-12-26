import { createAccountSync } from './accountSync';
import { applyChanges } from '../sync/workspaceChanges';

const nb = (id) => ({ id, title: id, sections: [], updatedAt: 1 });

it('les cahiers disparus reviennent dans la corbeille, sans toucher aux autres ni aux supprimés', async () => {
  let ws = { folders: [], notebooks: [nb('a')], trash: { notebooks: [{ ...nb('b'), deletedAt: 5 }], pages: [] } };
  const rows = ['a', 'b', 'c', 'd', 'gone'].map((id) => ({ id, data: nb(id), deleted: id === 'gone' }));
  const legacy = {
    api: { list: async () => rows, get: async (kind, ids) => rows.filter((r) => ids.includes(r.id)) },
    images: { has: async () => true, download: async () => {} },
    store: { load: () => null, save: () => {} },
  };
  const account = createAccountSync({
    repo: { api: {}, images: {} },
    workspace: { read: () => ws, normalize: (n) => n, apply: (c) => (ws = applyChanges(ws, c)), canFit: () => true },
    store: { load: () => null, save: () => {} },
    legacy,
    newId: () => 'x',
  });
  expect(await account.recoverLost()).toBe(2);
  expect(ws.notebooks.map((n) => n.id)).toEqual(['a']);
  expect(ws.trash.notebooks.map((n) => n.id).sort()).toEqual(['b', 'c', 'd']);
  expect(await account.recoverLost()).toBe(0);
});

it('un cahier retrouvé, encore présent sur Drive, reste dans la corbeille après synchronisation et redémarrage', async () => {
  const { createDriveDevice, createFakeDrive } = require('./fakeDrive');
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  const b = createDriveDevice(drive, 'B');
  ['n1', 'n2', 'n3', 'n4'].forEach((id) => a.add(nb(id)));
  await a.sync();
  // L'appareil B les a remis à la Corbeille sans jamais les avoir synchronisés.
  b.ws.trash.notebooks = ['n1', 'n2', 'n3', 'n4'].map((id) => ({ ...nb(id), folderId: null, pinned: false, deletedAt: 9 }));
  await b.sync();
  b.restart();
  await b.sync();
  expect(b.ws.trash.notebooks.map((n) => n.id).sort()).toEqual(['n1', 'n2', 'n3', 'n4']);
  expect(b.ws.notebooks).toEqual([]);
  await a.sync();
  expect(a.ws.trash.notebooks).toHaveLength(4);
});
