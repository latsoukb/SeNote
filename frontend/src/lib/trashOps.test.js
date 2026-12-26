import { restoreNotebook, trashNotebook } from './trashOps';

const workspace = (n) => ({
  folders: [],
  notebooks: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, title: `Cahier ${i}`, folderId: i % 2 ? 'f' : null, sections: [] })),
  trash: { notebooks: [], pages: [] },
});
const all = (ws) => ws.notebooks.map((n) => n.id);

describe.each([1, 2, 10, 20])('%i cahiers supprimés ensemble', (count) => {
  const start = workspace(25);
  const ids = all(start).slice(0, count);
  const trashed = ids.reduce((ws, id) => trashNotebook(ws, id).workspace, start);

  it('tous en corbeille, aucun perdu', () => {
    expect(trashed.trash.notebooks.map((n) => n.id).sort()).toEqual([...ids].sort());
    expect(trashed.notebooks).toHaveLength(25 - count);
  });

  it('chacun restaurable, à l’identique', () => {
    const restored = ids.reduce((ws, id) => restoreNotebook(ws, id).workspace, trashed);
    expect(restored.trash.notebooks).toEqual([]);
    const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(restored.notebooks)).toEqual(byId(start.notebooks));
  });
});

it('un identifiant inconnu ne change rien, un cahier partagé perd son partage', () => {
  const ws = workspace(1);
  expect(trashNotebook(ws, 'x')).toBeNull();
  expect(restoreNotebook(ws, 'n0')).toBeNull();
  ws.notebooks[0].collab = { role: 'owner' };
  expect(trashNotebook(ws, 'n0').entry.collab).toBeUndefined();
});
