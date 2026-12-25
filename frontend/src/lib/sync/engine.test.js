import { deleteFolderPlan, flattenTree, moveFolderTo, pathNames, repairTree } from '../folderTree';
import { createDevice, createServer } from './testKit';

const nb = (id, title, at, extra = {}) => ({ id, title, createdAt: at, updatedAt: at, sections: [{ id: 's', pages: [{ id: 'p', text: title }] }], ...extra });
const pageText = (n) => n.sections[0].pages[0].text;

describe('synchronisation des cahiers', () => {
  test('un cahier créé sur A arrive sur B ; rien n’est renvoyé quand rien ne change', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Maths', 100));
    await a.sync();
    await b.sync();
    expect(b.ws.notebooks.map((n) => n.title)).toEqual(['Maths']);
    const gets = server.gets;
    const pushes = server.pushes;
    await b.sync();
    await a.sync();
    expect(server.gets).toBe(gets);
    expect(server.pushes).toBe(pushes);
    expect(a.engine.pending()).toBe(0);
  });

  test('hors ligne : le travail reste à envoyer, puis part au retour du réseau', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Maths', 100));
    await a.sync();
    await b.sync();
    server.online = false;
    a.edit('n1', { sections: [{ id: 's', pages: [{ id: 'p', text: 'Maths v2' }] }] }, 200);
    await a.sync();
    expect(a.engine.status()).toBe('offline');
    expect(a.engine.pending()).toBe(1);
    a.restart(); // l'appli redémarre toujours hors ligne : l'état reste
    expect(a.engine.pending()).toBe(1);
    server.online = true;
    await a.sync();
    expect(a.engine.pending()).toBe(0);
    await b.sync();
    expect(pageText(b.find('n1'))).toBe('Maths v2');
  });

  test('conflit : la version la plus récente reste, l’autre est gardée en copie (rien de perdu)', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Maths', 100));
    await a.sync();
    await b.sync();
    a.edit('n1', { sections: [{ id: 's', pages: [{ id: 'p', text: 'version A' }] }] }, 300);
    b.edit('n1', { sections: [{ id: 's', pages: [{ id: 'p', text: 'version B' }] }] }, 200);
    await a.sync(); // A part en premier
    await b.sync(); // B (plus ancien) rencontre le conflit
    expect(pageText(b.find('n1'))).toBe('version A'); // la plus récente gagne
    const copies = b.ws.notebooks.filter((n) => n.id !== 'n1');
    expect(copies).toHaveLength(1);
    expect(pageText(copies[0])).toBe('version B'); // la version écartée est conservée
    expect(copies[0].title).toMatch(/copie en conflit/);
    expect(b.events.some((e) => e.type === 'conflict')).toBe(true);
    await b.sync();
    await a.sync();
    expect(a.ws.notebooks.map(pageText).sort()).toEqual(['version A', 'version B']);
    expect(a.engine.pending() + b.engine.pending()).toBe(0);
  });

  test('conflit : si ma version est plus récente, elle reste et la distante devient une copie', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Maths', 100));
    await a.sync();
    await b.sync();
    a.edit('n1', { sections: [{ id: 's', pages: [{ id: 'p', text: 'version A' }] }] }, 200);
    b.edit('n1', { sections: [{ id: 's', pages: [{ id: 'p', text: 'version B' }] }] }, 400);
    await a.sync();
    await b.sync();
    expect(pageText(b.find('n1'))).toBe('version B');
    expect(b.ws.notebooks.filter((n) => n.id !== 'n1').map(pageText)).toEqual(['version A']);
    await a.sync();
    expect(pageText(a.find('n1'))).toBe('version B');
    expect(a.ws.notebooks).toHaveLength(2);
  });

  test('réponse perdue après un envoi réussi : pas de faux conflit ni de copie', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    a.add(nb('n1', 'Maths', 100));
    const real = server.api.push;
    server.api.push = async (...args) => {
      await real(...args); // le serveur écrit…
      throw Object.assign(new Error('Failed to fetch'), { kind: 'network' }); // …mais la réponse se perd
    };
    await a.sync();
    server.api.push = real;
    a.restart();
    await a.sync();
    expect(a.ws.notebooks).toHaveLength(1);
    expect(a.events.filter((e) => e.type === 'conflict')).toHaveLength(0);
    expect(a.engine.pending()).toBe(0);
  });

  test('Corbeille et restauration se propagent', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Maths', 100));
    await a.sync();
    await b.sync();
    a.ws = { ...a.ws, notebooks: [], trash: { ...a.ws.trash, notebooks: [{ ...nb('n1', 'Maths', 100), deletedAt: 500 }] } };
    await a.sync();
    await b.sync();
    expect(b.ws.notebooks).toHaveLength(0);
    expect(b.ws.trash.notebooks.map((n) => n.id)).toEqual(['n1']);
    expect(b.ws.trash.notebooks[0].deletedAt).toBe(500);
    // restauré sur B
    b.ws = { ...b.ws, trash: { ...b.ws.trash, notebooks: [] }, notebooks: [nb('n1', 'Maths', 100)] };
    await b.sync();
    await a.sync();
    expect(a.ws.notebooks.map((n) => n.id)).toEqual(['n1']);
    expect(a.ws.trash.notebooks).toHaveLength(0);
  });

  test('suppression définitive propagée ; modifiée ailleurs entre-temps : le cahier revient', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Maths', 100));
    a.add(nb('n2', 'Histoire', 100));
    await a.sync();
    await b.sync();
    a.ws = { ...a.ws, notebooks: a.ws.notebooks.filter((n) => n.id !== 'n1') };
    b.edit('n2', { title: 'Histoire 2' }, 300);
    await a.sync();
    await b.sync();
    expect(b.find('n1')).toBeUndefined();
    a.ws = { ...a.ws, notebooks: a.ws.notebooks.filter((n) => n.id !== 'n2') };
    b.edit('n2', { title: 'Histoire 3' }, 400);
    await b.sync(); // B envoie sa modification d'abord
    await a.sync(); // A veut supprimer une version dépassée
    expect(a.find('n2')?.title).toBe('Histoire 3');
  });

  test('garde-fou : un état local vide n’efface jamais le compte, il est restauré', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    for (let i = 1; i <= 5; i += 1) a.add(nb(`n${i}`, `Cahier ${i}`, 100 + i));
    await a.sync();
    a.ws = { folders: [], notebooks: [], trash: { notebooks: [], pages: [] } }; // stockage local corrompu
    await a.sync();
    expect(a.events.some((e) => e.type === 'safeguard')).toBe(true);
    expect(a.ws.notebooks).toHaveLength(5);
    expect([...server.tables.notebooks.values()].every((r) => !r.deleted_at && r.data)).toBe(true);
  });

  test('images : envoyées avant le cahier, téléchargées sur l’autre appareil ; hors ligne le cahier ne part pas', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.localImages.set('i:abc', 'BLOB');
    a.add({ ...nb('n1', 'PDF', 100), sections: [{ id: 's', pages: [{ id: 'p', pdfBackground: 'img:abc' }] }] });
    server.online = false;
    await a.sync();
    expect(server.tables.notebooks.size).toBe(0);
    server.online = true;
    await a.sync();
    expect(server.images.get('i:abc')).toBe('BLOB');
    await b.sync();
    expect(b.localImages.get('i:abc')).toBe('BLOB');
    expect(b.ws.notebooks).toHaveLength(1);
  });

  test('stockage plein : le cahier est signalé, pas perdu, et revient quand la place existe', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.add(nb('n1', 'Gros', 100));
    await a.sync();
    b.canFit = () => false;
    await b.sync();
    expect(b.ws.notebooks).toHaveLength(0);
    expect(b.events.some((e) => e.type === 'blocked')).toBe(true);
    b.canFit = () => true;
    await b.sync();
    expect(b.ws.notebooks).toHaveLength(1);
  });

  test('dossiers : renommer sur A se retrouve sur B ; suppression propagée', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.ws = { ...a.ws, folders: [{ id: 'f1', name: 'Cours', color: 'x', icon: 'folder' }] };
    await a.sync();
    await b.sync();
    expect(b.ws.folders.map((f) => f.name)).toEqual(['Cours']);
    a.ws = { ...a.ws, folders: [{ id: 'f1', name: 'Cours 2', color: 'x', icon: 'folder' }] };
    await a.sync();
    await b.sync();
    expect(b.ws.folders[0].name).toBe('Cours 2');
    a.ws = { ...a.ws, folders: [] };
    await a.sync();
    await b.sync();
    expect(b.ws.folders).toHaveLength(0);
  });

  test('arborescence : 12 niveaux envoyés dans le désordre, puis déplacement et suppression sur B', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    // Enfants avant parents, et plus de dossiers qu'un lot de réception (5).
    const chain = Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, name: `N${i}`, parentId: i ? `f${i - 1}` : null }));
    a.ws = { ...a.ws, folders: [...chain].reverse() };
    a.add({ ...nb('n1', 'Maths', 100), folderId: 'f11' });
    await a.sync();
    await b.sync();
    expect(pathNames(b.ws.folders, 'f11')).toEqual(chain.map((f) => f.name));
    expect(b.ws.notebooks[0].folderId).toBe('f11');

    b.ws = { ...b.ws, folders: moveFolderTo(b.ws.folders, 'f5', null) };
    await b.sync();
    await a.sync();
    expect(pathNames(a.ws.folders, 'f11')).toEqual(chain.slice(5).map((f) => f.name));

    const plan = deleteFolderPlan(b.ws.folders, b.ws.notebooks, 'f11');
    b.ws = { ...b.ws, folders: plan.folders, notebooks: plan.notebooks };
    await b.sync();
    await a.sync();
    expect(a.ws.folders).toHaveLength(11);
    expect(a.ws.notebooks[0].folderId).toBe('f10');
  });

  test('arborescence : déplacements croisés sur deux appareils (boucle) : tout reste visible', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    const b = createDevice(server, 'B');
    a.ws = { ...a.ws, folders: [{ id: 'x', name: 'X', parentId: null }, { id: 'y', name: 'Y', parentId: null }] };
    await a.sync();
    await b.sync();
    a.ws = { ...a.ws, folders: moveFolderTo(a.ws.folders, 'x', 'y') };
    b.ws = { ...b.ws, folders: moveFolderTo(b.ws.folders, 'y', 'x') };
    await a.sync();
    await b.sync();
    await a.sync();
    [a, b].forEach((d) => {
      const view = repairTree(d.ws.folders, d.ws.notebooks);
      expect(flattenTree(view.folders)).toHaveLength(2);
    });
  });

  test('une demande pendant un cycle en provoque un de plus, pas davantage', async () => {
    const server = createServer();
    const a = createDevice(server, 'A');
    a.add(nb('n1', 'Maths', 100));
    const first = a.sync();
    a.sync();
    a.sync();
    await first;
    expect(server.tables.notebooks.size).toBe(1);
  });
});
