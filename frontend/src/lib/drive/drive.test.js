import { createDriveClient } from './client';
import { createDriveDevice, createFakeDrive, fakeBlob } from './fakeDrive';
import { createServer, createDevice } from '../sync/testKit';
import { IMAGE_GRACE_MS } from './repo';

const page = (text, extra = {}) => [{ id: 's', pages: [{ id: 'p', text, ...extra }] }];
const nb = (id, title, at, extra = {}) => ({ id, title, createdAt: at, updatedAt: at, sections: page(title), ...extra });
const text = (n) => n.sections[0].pages[0].text;
const texts = (d) => d.ws.notebooks.map(text).sort();

const two = async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  const b = createDriveDevice(drive, 'B');
  a.add(nb('n1', 'Maths', 100));
  await a.sync();
  await b.sync();
  return { drive, a, b };
};

test('premier passage : données hors de vue, rien de renvoyé quand rien ne change', async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  a.add(nb('n1', 'Maths', 100));
  a.ws.folders = [{ id: 'd1', name: 'Terminale', color: '#f00' }];
  await a.sync();
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Terminale', 'SeNote/Maths.pdf'].sort());
  expect(drive.of('nb').map((f) => f.space)).toEqual(['appDataFolder']);
  expect(a.status().status).toBe('idle');
  expect(a.account.pending()).toBe(0);
  const before = drive.files.size;
  drive.log.length = 0;
  await a.sync();
  expect(drive.files.size).toBe(before);
  expect(drive.log.filter((l) => !l.startsWith('GET'))).toEqual([]);
});

test('autre appareil : les cahiers et les dossiers reviennent (listes sur plusieurs pages)', async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  for (let i = 0; i < 8; i += 1) a.add(nb(`n${i}`, `Cahier ${i}`, 100 + i));
  a.ws.folders = [{ id: 'd1', name: 'Terminale' }];
  a.ws.trash.notebooks = [{ ...nb('t1', 'Jeté', 50), deletedAt: 60 }];
  await a.sync();
  const b = createDriveDevice(drive, 'B');
  await b.sync();
  expect(b.ws.notebooks).toHaveLength(8);
  expect(b.ws.trash.notebooks.map((n) => n.title)).toEqual(['Jeté']);
  expect(b.ws.folders[0].name).toBe('Terminale');
  expect(drive.of('nb')).toHaveLength(9);
});

test('accès refusé ou jeton absent : rien ne part, rien ne se perd, on réessaie plus tard', async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  a.connected = false;
  a.add(nb('n1', 'Maths', 100));
  await a.sync();
  expect(a.status()).toMatchObject({ status: 'error', error: 'auth' });
  expect(drive.files.size).toBe(0);
  expect(a.ws.notebooks).toHaveLength(1);
  a.connected = true;
  await a.sync();
  expect(drive.of('nb')).toHaveLength(1);
});

test('hors ligne puis retour réseau, même après redémarrage', async () => {
  const { drive, a, b } = await two();
  drive.online = false;
  a.edit('n1', { sections: page('v2') }, 200);
  a.add(nb('n2', 'Hors ligne', 210));
  await a.sync();
  expect(a.status().status).toBe('offline');
  expect(a.account.pending()).toBe(2);
  a.restart();
  await a.sync();
  expect(a.account.pending()).toBe(2);
  drive.online = true;
  await a.sync();
  expect(a.account.pending()).toBe(0);
  await b.sync();
  expect(texts(b)).toEqual(['Hors ligne', 'v2']);
});

test('conflit : la plus récente reste, l’autre est gardée en copie, puis tout converge', async () => {
  const { a, b } = await two();
  a.edit('n1', { sections: page('version A') }, 300);
  b.edit('n1', { sections: page('version B') }, 200);
  await a.sync();
  await b.sync();
  await a.sync();
  await b.sync();
  expect(text(a.find('n1'))).toBe('version A');
  expect(texts(a)).toEqual(['version A', 'version B']);
  expect(texts(b)).toEqual(['version A', 'version B']);
  expect(b.events.some((e) => e.type === 'conflict')).toBe(true);
});

test('envois vraiment simultanés (fourche dans Drive) : aucune version perdue, une seule copie', async () => {
  const { drive, a, b } = await two();
  a.edit('n1', { sections: page('version A') }, 300);
  b.edit('n1', { sections: page('version B') }, 400);
  // Les deux appareils listent avant que l'un ou l'autre n'ait écrit.
  await Promise.all([a.sync(), b.sync()]);
  for (let i = 0; i < 3; i += 1) {
    drive.clock.t += 120_000;
    await a.sync();
    await b.sync();
  }
  expect(texts(a)).toEqual(['version A', 'version B']);
  expect(texts(b)).toEqual(['version A', 'version B']);
  expect(text(a.find('n1'))).toBe('version B');
  expect(a.ws.notebooks).toHaveLength(2);
});

test('deux appareils résolvent la même fourche en même temps : une seule copie', async () => {
  const { drive, a, b } = await two();
  drive.online = true;
  a.edit('n1', { sections: page('version A') }, 300);
  b.edit('n1', { sections: page('version B') }, 400);
  await Promise.all([a.sync(), b.sync()]);
  drive.clock.t += 120_000;
  await Promise.all([a.sync(), b.sync()]);
  for (let i = 0; i < 3; i += 1) {
    drive.clock.t += 120_000;
    await a.sync();
    await b.sync();
  }
  expect(a.ws.notebooks).toHaveLength(2);
  expect(texts(b)).toEqual(['version A', 'version B']);
});

test('jamais d’écrasement : une version dépassée est refusée et les révisions restent limitées', async () => {
  const { drive, a } = await two();
  for (let i = 2; i < 8; i += 1) {
    a.edit('n1', { sections: page(`v${i}`) }, i * 100);
    await a.sync();
  }
  expect(drive.of('nb')).toHaveLength(2); // la tête et la précédente
});

test('Drive plein : message, rien de perdu, les suppressions passent et libèrent, puis tout part', async () => {
  const { drive, a, b } = await two();
  drive.limit = drive.usage() + 50;
  a.add(nb('n2', 'Nouveau', 200));
  await a.sync();
  expect(a.status()).toMatchObject({ status: 'error', error: 'quota' });
  expect(a.ws.notebooks).toHaveLength(2);
  expect(a.account.pending()).toBe(1);
  await b.sync(); // l'autre appareil reçoit toujours
  expect(b.status().status).toBe('idle');
  drive.limit = 15e9;
  await a.sync();
  expect(a.account.pending()).toBe(0);
});

test('Drive plein pendant un conflit : le cahier attend, aucune version n’est touchée', async () => {
  const { drive, a, b } = await two();
  a.edit('n1', { sections: page('version A') }, 300);
  b.edit('n1', { sections: page('version B') }, 400);
  await Promise.all([a.sync(), b.sync()]);
  drive.clock.t += 120_000;
  drive.limit = drive.usage();
  await a.sync();
  await b.sync();
  expect(text(a.find('n1'))).toBe('version A');
  expect(text(b.find('n1'))).toBe('version B');
  drive.limit = 15e9;
  await a.sync();
  await b.sync();
  await a.sync();
  expect(texts(a)).toEqual(['version A', 'version B']);
});

test('gros cahier, images et PDF : envoyés avant le cahier, retrouvés sur l’autre appareil', async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  a.blobs.set('i:fond', fakeBlob('x'.repeat(200_000)));
  a.blobs.set('s:pdf', fakeBlob('%PDF'.repeat(2_000_000), 'application/pdf'));
  a.add(nb('g', 'Gros', 100, { sections: [{ id: 's', pages: Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, text: 'trait '.repeat(3000), pdfSource: { id: 'pdf' }, pdfBackground: 'img:fond' })) }] }));
  await a.sync();
  expect(a.status().status).toBe('idle');
  expect(drive.of('img')).toHaveLength(2);
  const b = createDriveDevice(drive, 'B');
  await b.sync();
  expect(b.find('g').sections[0].pages).toHaveLength(200);
  expect(b.blobs.get('s:pdf').size).toBe(8_000_000);
  expect(b.blobs.get('i:fond').size).toBe(200_000);
});

test('corbeille puis suppression définitive : propagée, contenu et images effacés de Drive', async () => {
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A');
  const b = createDriveDevice(drive, 'B');
  a.blobs.set('i:fond', fakeBlob('image'));
  a.add(nb('n1', 'Maths', 100, { sections: page('secret', { pdfBackground: 'img:fond' }) }));
  await a.sync();
  await b.sync();
  a.destroy('n1');
  drive.clock.t += IMAGE_GRACE_MS + 1000;
  await a.sync();
  await b.sync();
  expect(b.ws.notebooks).toEqual([]);
  expect(drive.of('img')).toEqual([]);
  expect([...drive.files.values()].some((f) => String(f.content).includes('secret'))).toBe(false);
});

test('supprimé ici mais modifié ailleurs : la modification gagne', async () => {
  const { a, b } = await two();
  b.edit('n1', { sections: page('retravaillé') }, 500);
  await b.sync();
  a.destroy('n1');
  await a.sync();
  await a.sync();
  expect(texts(a)).toEqual(['retravaillé']);
});

test('fichiers effacés à la main dans Drive : renvoyés, jamais supprimés de l’appareil', async () => {
  const { drive, a } = await two();
  a.blobs.set('i:fond', fakeBlob('image'));
  a.edit('n1', { sections: page('avec image', { pdfBackground: 'img:fond' }) }, 200);
  await a.sync();
  drive.files.clear();
  drive.clock.t += 120_000;
  a.restart();
  await a.sync();
  expect(texts(a)).toEqual(['avec image']);
  expect(drive.of('nb')).toHaveLength(1);
  expect(drive.of('img')).toHaveLength(1);
});

test('autre compte Google : tout est envoyé au nouveau Drive, l’ancien n’est pas touché', async () => {
  const { drive, a } = await two();
  const other = createFakeDrive({ accountId: 'compte-2' });
  const kept = drive.files.size;
  drive.fetch = other.fetch;
  a.restart();
  await a.sync();
  expect(other.of('nb')).toHaveLength(1);
  expect(drive.files.size).toBe(kept);
  expect(a.ws.notebooks).toHaveLength(1);
});

test('erreurs Google traduites', async () => {
  const of = (status, body) => createDriveClient({ getToken: async () => 't', fetchImpl: async () => ({ ok: false, status, text: async () => body }) }).about();
  await expect(of(403, 'storageQuotaExceeded')).rejects.toMatchObject({ kind: 'quota' });
  await expect(of(403, 'userRateLimitExceeded')).rejects.toMatchObject({ kind: 'server' });
  await expect(of(401, 'x')).rejects.toMatchObject({ kind: 'auth' });
  await expect(of(503, 'x')).rejects.toMatchObject({ kind: 'server' });
});

/* ── Migration depuis Supabase ─────────────────────────────────────── */

const seededServer = async () => {
  const server = createServer();
  const old = createDevice(server, 'ancien');
  old.localImages.set('i:fond', fakeBlob('image'));
  old.add(nb('n1', 'Maths', 100, { sections: page('Maths', { pdfBackground: 'img:fond' }) }));
  old.add(nb('n2', 'SVT', 110));
  old.ws.folders = [{ id: 'd1', name: 'Terminale' }];
  await old.sync();
  return { server, old };
};

test('migration : reprise, envoi, vérification, trace ; l’ancien serveur n’est jamais écrit', async () => {
  const { server } = await seededServer();
  const drive = createFakeDrive();
  const pushes = server.pushes;
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.sync();
  expect(texts(a)).toEqual(['Maths', 'SVT']);
  expect(drive.of('nb')).toHaveLength(2);
  expect(drive.of('img')).toHaveLength(1);
  expect(drive.of('mg')).toHaveLength(1);
  expect(a.events).toContainEqual({ type: 'migrated', count: 2 });
  a.edit('n1', { sections: page('après migration') }, 900);
  await a.sync();
  expect(server.pushes).toBe(pushes);
  expect(server.tables.notebooks.get('n1').data.sections[0].pages[0].text).toBe('Maths');
  const b = createDriveDevice(drive, 'B', { legacy: server });
  await b.sync();
  expect(texts(b)).toEqual(['SVT', 'après migration']); // pas de vieille copie
});

test('migration : un cahier supprimé ensuite ne revient pas de l’ancien serveur', async () => {
  const { server } = await seededServer();
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.sync();
  a.destroy('n2');
  await a.sync();
  const b = createDriveDevice(drive, 'B', { legacy: server });
  await b.sync();
  expect(texts(b)).toEqual(['Maths']);
});

test('migration : appareil de l’ancienne synchro, inchangé → la version Drive remplace, sans copie', async () => {
  const { server, old } = await seededServer();
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.sync();
  a.edit('n1', { sections: page('plus récent', { pdfBackground: 'img:fond' }) }, 900);
  await a.sync();
  const b = createDriveDevice(drive, 'B', { legacy: server, legacyState: old.engine.getState() });
  b.ws = Object.assign(b.ws, JSON.parse(JSON.stringify(old.ws)));
  await b.sync();
  expect(texts(b)).toEqual(['SVT', 'plus récent']);
});

test('migration : une vieille version qui écrit encore sur Supabase n’écrase rien', async () => {
  const { server, old } = await seededServer();
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.sync();
  a.edit('n2', { sections: page('sur Drive') }, 500);
  await a.sync();
  old.edit('n2', { sections: page('vieille appli') }, 800);
  await old.sync();
  a.restart();
  await a.sync();
  expect(texts(a)).toEqual(['Maths', 'sur Drive', 'vieille appli']);
});

test('migration interrompue (Drive plein) : pas de trace, reprise ensuite sans doublon', async () => {
  const { server } = await seededServer();
  const drive = createFakeDrive();
  drive.limit = 100;
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.sync();
  expect(a.status()).toMatchObject({ error: 'quota' });
  expect(texts(a)).toEqual(['Maths', 'SVT']); // déjà revenus sur l'appareil
  expect(drive.of('mg')).toHaveLength(0);
  drive.limit = 15e9;
  await a.sync();
  expect(texts(a)).toEqual(['Maths', 'SVT']);
  expect(drive.of('mg')).toHaveLength(1);
  a.restart();
  await a.sync();
  expect(texts(a)).toEqual(['Maths', 'SVT']);
});

test('migration : ancien appareil aux données locales perdues → les cahiers reviennent du serveur', async () => {
  const { server, old } = await seededServer();
  const a = createDriveDevice(createFakeDrive(), 'A', { legacy: server, legacyState: old.engine.getState() });
  await a.sync();
  expect(texts(a)).toEqual(['Maths', 'SVT']);
});

test('migration : image introuvable → cahier non marqué migré', async () => {
  const { server } = await seededServer();
  server.images.clear();
  const drive = createFakeDrive();
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.sync();
  const marker = JSON.parse(drive.of('mg')[0].content);
  expect(Object.keys(marker.notebooks)).toEqual(['n2']);
});

test('sans Drive (refus) : les cahiers de l’ancien serveur reviennent quand même, sans rien écrire', async () => {
  const { server } = await seededServer();
  const drive = createFakeDrive();
  const pushes = server.pushes;
  const a = createDriveDevice(drive, 'A', { legacy: server });
  await a.account.importOnly();
  expect(texts(a)).toEqual(['Maths', 'SVT']);
  expect(server.pushes).toBe(pushes);
  expect(drive.files.size).toBe(0);
  await a.sync(); // accepté plus tard
  expect(drive.of('nb')).toHaveLength(2);
  expect(texts(a)).toEqual(['Maths', 'SVT']);
});
