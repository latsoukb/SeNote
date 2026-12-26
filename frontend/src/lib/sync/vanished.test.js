import { createDevice, createServer } from './testKit';

const titles = (d) => d.ws.notebooks.map((n) => n.title).sort();

it('un cahier disparu sans corbeille ni suppression définitive revient du compte', async () => {
  const server = createServer();
  const dev = createDevice(server, 'a', { wasPurged: () => false });
  ['un', 'deux', 'trois', 'quatre', 'cinq'].forEach((t) => dev.add({ id: t, title: t, updatedAt: 1 }));
  await dev.sync();
  dev.ws.notebooks = dev.ws.notebooks.filter((n) => n.title !== 'deux');
  await dev.sync();
  expect(titles(dev)).toEqual(['cinq', 'deux', 'quatre', 'trois', 'un']);
});

it('une suppression définitive voulue est bien envoyée au compte', async () => {
  const server = createServer();
  const purged = new Set();
  const dev = createDevice(server, 'a', { wasPurged: (id) => purged.has(id) });
  ['un', 'deux', 'trois'].forEach((t) => dev.add({ id: t, title: t, updatedAt: 1 }));
  await dev.sync();
  const [gone] = dev.ws.notebooks;
  purged.add(gone.id);
  dev.ws.notebooks = dev.ws.notebooks.filter((n) => n.id !== gone.id);
  await dev.sync();
  expect(dev.ws.notebooks).toHaveLength(2);
  expect(server.tables.notebooks.get(gone.id).deleted_at).toBeTruthy();
});
