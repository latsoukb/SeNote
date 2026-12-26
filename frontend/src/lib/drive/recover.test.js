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
