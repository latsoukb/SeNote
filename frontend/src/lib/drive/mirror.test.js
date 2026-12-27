import { createDriveDevice, createFakeDrive } from './fakeDrive';

const nb = (id, title, at, folderId = null) => ({ id, title, createdAt: at, updatedAt: at, folderId, sections: [{ id: 's', pages: [{ id: 'p', text: title }] }] });
const F = (id, name, parentId = null) => ({ id, name, parentId });
const trashIt = (dev, id) => {
  const n = dev.ws.notebooks.find((x) => x.id === id);
  dev.ws = { ...dev.ws, notebooks: dev.ws.notebooks.filter((x) => x.id !== id), trash: { ...dev.ws.trash, notebooks: [{ ...n, deletedAt: 9 }, ...dev.ws.trash.notebooks] } };
};
const restore = (dev, id) => {
  const { deletedAt, ...n } = dev.ws.trash.notebooks.find((x) => x.id === id);
  dev.ws = { ...dev.ws, notebooks: [n, ...dev.ws.notebooks], trash: { ...dev.ws.trash, notebooks: dev.ws.trash.notebooks.filter((x) => x.id !== id) } };
};
const noJson = (drive) => expect(drive.tree().filter((p) => /json|Images|Cahiers/i.test(p))).toEqual([]);

const start = async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  a.ws.folders = [F('t', 'Terminale'), F('m', 'Maths', 't')];
  a.add(nb('n1', 'Algèbre', 100, 'm'));
  a.add(nb('n2', 'Journal', 101));
  await a.sync();
  return { drive, a };
};

test('le Drive visible est rangé comme l’application, sans rien de technique', async () => {
  const { drive, a } = await start();
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Journal.pdf', 'SeNote/Terminale', 'SeNote/Terminale/Maths', 'SeNote/Terminale/Maths/Algèbre.pdf']);
  noJson(drive);
  expect(a.status().status).toBe('idle');
  // Rien n'a changé : aucune requête d'écriture.
  drive.log.length = 0;
  await a.sync();
  expect(drive.log.filter((l) => !l.startsWith('GET'))).toEqual([]);
});

test('créer, déplacer, renommer, supprimer : Drive suit', async () => {
  const { drive, a } = await start();
  a.ws.folders = [F('t', 'Terminale S'), F('m', 'Maths')]; // renommé, et Maths sorti de Terminale
  a.edit('n2', { folderId: 't', title: 'Mon journal' }, 200);
  await a.sync();
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Maths', 'SeNote/Maths/Algèbre.pdf', 'SeNote/Terminale S', 'SeNote/Terminale S/Mon journal.pdf']);
  a.ws.folders = [F('t', 'Terminale S')];
  a.edit('n1', { folderId: null }, 300);
  await a.sync();
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Algèbre.pdf', 'SeNote/Terminale S', 'SeNote/Terminale S/Mon journal.pdf']);
  noJson(drive);
});

test.each([1, 2, 10, 20])('supprimer %i cahiers ensemble puis les restaurer un par un', async (count) => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  const ids = Array.from({ length: 22 }, (_, i) => `n${i}`);
  ids.forEach((id, i) => a.add(nb(id, `Cahier ${String(i).padStart(2, '0')}`, 100 + i)));
  await a.sync();
  const pdfs = () => drive.tree().filter((p) => p.endsWith('.pdf')).length;
  expect(pdfs()).toBe(22);
  ids.slice(0, count).forEach((id) => trashIt(a, id));
  await a.sync();
  expect(pdfs()).toBe(22 - count);
  expect(a.ws.notebooks).toHaveLength(22 - count);
  for (let i = 0; i < count; i += 1) {
    restore(a, ids[i]);
    await a.sync();
    expect(pdfs()).toBe(22 - count + i + 1);
  }
  noJson(drive);
});

test('ancienne disposition : JSON et images quittent le Drive visible, sans rien perdre', async () => {
  const drive = createFakeDrive();
  const old = createDriveDevice(drive, 'A', { tidy: false });
  old.ws.folders = [F('t', 'Terminale')];
  old.add(nb('n1', 'Maths', 100, 't'));
  old.add(nb('n2', 'SVT', 101));
  await old.sync();
  drive.asBefore();
  expect(drive.tree()).toEqual(expect.arrayContaining(['SeNote/Cahiers']));

  const now = createDriveDevice(drive, 'B');
  await now.sync();
  expect(now.ws.notebooks.map((n) => n.title).sort()).toEqual(['Maths', 'SVT']);
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/SVT.pdf', 'SeNote/Terminale', 'SeNote/Terminale/Maths.pdf']);
  noJson(drive);

  // Une tablette neuve retrouve tout, depuis l'espace privé seul.
  const fresh = createDriveDevice(drive, 'C');
  await fresh.sync();
  expect(fresh.ws.notebooks.map((n) => n.title).sort()).toEqual(['Maths', 'SVT']);
  expect(fresh.ws.folders.map((f) => f.name)).toEqual(['Terminale']);
});

test('un autre appareil : ses suppressions suivent, ce qu’on n’a jamais vu reste', async () => {
  const { drive, a } = await start();
  const b = createDriveDevice(drive, 'B');
  await b.sync();
  a.add(nb('n3', 'Nouveau', 200));
  await a.sync();
  await b.sync();
  b.destroy('n3');
  b.ws.trash.notebooks = [];
  await b.sync();
  expect(drive.tree().some((p) => p.endsWith('Nouveau.pdf'))).toBe(false);
  await a.sync();
  expect(drive.tree().filter((p) => p.endsWith('.pdf'))).toHaveLength(2);
});

test('Drive plein pendant le déménagement : rien n’est effacé avant d’être copié', async () => {
  const drive = createFakeDrive();
  const old = createDriveDevice(drive, 'A', { tidy: false });
  old.add(nb('n1', 'Maths', 100));
  await old.sync();
  drive.asBefore();
  drive.limit = drive.usage(); // plus un octet de libre
  const now = createDriveDevice(drive, 'B');
  await now.sync();
  expect(drive.of('nb').filter((f) => !f.trashed)).toHaveLength(1);
  expect(now.ws.notebooks.map((n) => n.title)).toEqual(['Maths']);
});

test('connexion sans l’espace privé : les PDF suivent, aucun fichier technique visible, puis tout part après reconnexion', async () => {
  const drive = createFakeDrive();
  drive.appdata = false;
  const a = createDriveDevice(drive, 'A');
  a.ws.folders = [F('t', 'Terminale')];
  a.add(nb('n1', 'Maths', 100, 't'));
  await a.sync();
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Terminale', 'SeNote/Terminale/Maths.pdf']);
  expect(a.status()).toMatchObject({ status: 'error', error: 'scope' });
  expect(a.events.some((e) => e.type === 'needsScope')).toBe(true);

  drive.appdata = true; // reconnexion
  a.restart();
  await a.sync();
  expect(a.status().status).toBe('idle');
  const b = createDriveDevice(drive, 'B');
  await b.sync();
  expect(b.ws.notebooks.map((n) => n.title)).toEqual(['Maths']);
  noJson(drive);
});
