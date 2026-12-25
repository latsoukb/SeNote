import { syncAppFoldersToDrive } from './googleDriveSync';

/** Faux Drive : dossiers en mémoire, appels REST utilisés par la copie PDF. */
const fakeDrive = () => {
  const files = new Map();
  let n = 0;
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const id = u.pathname.split('/files/')[1];
    if (init.method === 'POST') {
      const f = { ...JSON.parse(init.body), id: `d${(n += 1)}`, trashed: false };
      files.set(f.id, f);
      return reply(f);
    }
    if (id) {
      const f = files.get(id);
      if (!f) return reply({ error: { message: 'File not found' } }, 404);
      if (init.method === 'PATCH') {
        const add = u.searchParams.get('addParents');
        if (add) f.parents = [add];
        if (init.body) Object.assign(f, JSON.parse(init.body));
      }
      return reply(f);
    }
    const wanted = /value='([^']+)'/.exec(u.searchParams.get('q'))?.[1];
    return reply({ files: [...files.values()].filter((f) => f.appProperties?.senoteAppFolder === wanted) });
  };
  const path = (name) => {
    const out = [];
    let f = [...files.values()].find((x) => x.name === name);
    while (f) {
      out.unshift(f.name);
      f = files.get(f.parents[0]);
    }
    return out;
  };
  return { files, fetch, path };
};

const F = (id, name, parentId = null) => ({ id, name, parentId });

describe('copie PDF sur Google Drive : même arborescence', () => {
  const realFetch = global.fetch;
  let drive;
  beforeEach(() => {
    localStorage.clear();
    drive = fakeDrive();
    global.fetch = drive.fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  test('trois niveaux, enfants listés avant leurs parents', async () => {
    await syncAppFoldersToDrive('t', 'root', [F('m', 'Maths', 'c'), F('c', 'Cours', 'a'), F('a', 'Année')]);
    expect(drive.path('Maths')).toEqual(['Année', 'Cours', 'Maths']);
  });

  test('dossier déplacé dans SeNote : déplacé sur Drive, sans doublon', async () => {
    await syncAppFoldersToDrive('t', 'root', [F('a', 'Année'), F('c', 'Cours', 'a')]);
    await syncAppFoldersToDrive('t', 'root', [F('a', 'Année'), F('c', 'Cours')]);
    expect(drive.path('Cours')).toEqual(['Cours']);
    expect(drive.files.size).toBe(2);
  });

  test('correspondance locale perdue : les dossiers imbriqués sont retrouvés, pas recréés', async () => {
    const tree = [F('a', 'Année'), F('c', 'Cours', 'a')];
    await syncAppFoldersToDrive('t', 'root', tree);
    localStorage.clear();
    await syncAppFoldersToDrive('t', 'root', tree);
    expect(drive.files.size).toBe(2);
    expect(drive.path('Cours')).toEqual(['Année', 'Cours']);
  });
});
