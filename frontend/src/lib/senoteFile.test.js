import { strToU8, zipSync } from 'fflate';
import { LIMITS, MIGRATIONS, SenoteFileError, VERSION, buildSenoteFile, parseSenoteFile, prepareImport, senoteFileName } from './senoteFile';

// jsdom : Blob.arrayBuffer n'existe pas toujours
const toBlob = (bytes, type) => {
  const b = new Blob([bytes], { type });
  if (!b.arrayBuffer) b.arrayBuffer = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return b;
};

const notebook = () => ({
  id: 'nb-old',
  title: 'Maths',
  cover: 'cover-paper',
  folderId: 'f-old',
  pinned: true,
  bookmark: 'p2',
  sections: [
    {
      id: 'sec-1',
      title: 'Cours',
      pages: [
        { id: 'p1', template: 'seyes', strokes: [{ id: 's1', points: [[1, 2], [3, 4]], color: '#000' }], texts: [{ id: 't1', text: 'Bonjour é' }] },
        { id: 'p2', template: 'blank', pdfBackground: 'img:abc', pdfSource: { id: 'src1', page: 2 } },
        { id: 'p3', template: 'blank', pdfBackground: 'img:gone' },
      ],
    },
  ],
});
const readers = {
  readImage: async (id) => (id === 'abc' ? toBlob(new Uint8Array([1, 2, 3]), 'image/jpeg') : null),
  readSource: async (id) => (id === 'src1' ? toBlob(new Uint8Array([9, 9]), 'application/pdf') : null),
};
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e instanceof SenoteFileError ? e.code : `autre:${e.message}`;
  }
  return null;
};
const zip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(typeof v === 'string' ? v : JSON.stringify(v))])));
const manifest = (over = {}) => ({ format: 'senote', version: VERSION, media: [], ...over });

describe('format .senote', () => {
  test('le chemin des dossiers voyage avec le fichier (aller-retour)', async () => {
    const { bytes } = await buildSenoteFile(notebook(), readers, { folderPath: ['Année', 'Cours', 'Maths'] });
    expect(parseSenoteFile(bytes).folderPath).toEqual(['Année', 'Cours', 'Maths']);
  });

  test('sans dossier : aucun chemin, et un fichier ancien sans chemin reste lisible', async () => {
    const { bytes } = await buildSenoteFile(notebook(), readers);
    expect(parseSenoteFile(bytes).folderPath).toEqual([]);
  });

  test('chemin invalide à la lecture : noms vides et non-textes ignorés, 50 niveaux au plus', async () => {
    const bytes = zip({
      'manifest.json': manifest({ folderPath: ['A', '', '  ', 42, null, 'B'] }),
      'notebook.json': notebook(),
    });
    expect(parseSenoteFile(bytes).folderPath).toEqual(['A', 'B']);
    const deep = zip({
      'manifest.json': manifest({ folderPath: Array.from({ length: 80 }, (_, i) => `d${i}`) }),
      'notebook.json': notebook(),
    });
    expect(parseSenoteFile(deep).folderPath).toHaveLength(50);
  });

  test('aller-retour : pages, traits, textes et images identiques', async () => {
    const { bytes, missing } = await buildSenoteFile(notebook(), readers);
    expect(missing).toBe(1); // l'image « gone » n'est pas sur l'appareil
    const parsed = parseSenoteFile(bytes);
    expect(parsed.version).toBe(VERSION);
    expect(parsed.notebook.sections[0].pages[0].strokes).toEqual(notebook().sections[0].pages[0].strokes);
    expect(parsed.notebook.sections[0].pages[0].texts[0].text).toBe('Bonjour é');
    expect([...parsed.media.keys()].sort()).toEqual(['media/img-abc', 'media/src-src1']);
    expect(parsed.media.get('media/img-abc').blob.type).toBe('image/jpeg');
    expect(parsed.media.get('media/img-abc').blob.size).toBe(3);
  });

  test('import : nouveaux identifiants, références suivies, image absente retirée', async () => {
    const { bytes } = await buildSenoteFile(notebook(), readers);
    const out = prepareImport(parseSenoteFile(bytes), { folderId: 'f-new', now: 5 });
    const nb = out.notebook;
    expect(nb.id).not.toBe('nb-old');
    expect(nb.id).toMatch(/^nb-/);
    expect(nb.sections[0].id).not.toBe('sec-1');
    const [p1, p2, p3] = nb.sections[0].pages;
    expect([p1.id, p2.id, p3.id]).not.toContain('p1');
    expect(new Set([p1.id, p2.id, p3.id]).size).toBe(3);
    expect(nb.bookmark).toBe(p2.id); // la référence à une page suit son nouvel identifiant
    expect(nb.folderId).toBe('f-new');
    expect(nb.pinned).toBe(false);
    expect(nb.createdAt).toBe(5);
    expect(p2.pdfBackground).toBe(`img:${out.images[0][0]}`);
    expect(p2.pdfBackground).not.toBe('img:abc');
    expect(p2.pdfSource).toEqual({ id: out.sources[0][0], page: 2 });
    expect(p3.pdfBackground).toBeUndefined();
    expect(p1.strokes).toEqual(notebook().sections[0].pages[0].strokes); // le contenu est intact
  });

  test('deux imports du même fichier donnent deux cahiers distincts', async () => {
    const { bytes } = await buildSenoteFile(notebook(), readers);
    const a = prepareImport(parseSenoteFile(bytes));
    const b = prepareImport(parseSenoteFile(bytes));
    expect(a.notebook.id).not.toBe(b.notebook.id);
    expect(a.images[0][0]).not.toBe(b.images[0][0]);
  });

  test('version plus récente : message clair', () => {
    const bytes = zip({ 'manifest.json': manifest({ version: VERSION + 1 }), 'notebook.json': notebook() });
    expect(code(() => parseSenoteFile(bytes))).toBe('too_new');
  });

  test('version 0 ou sans migration connue : refusée proprement', () => {
    expect(MIGRATIONS[0]).toBeUndefined();
    const bytes = zip({ 'manifest.json': manifest({ version: 0 }), 'notebook.json': notebook() });
    expect(code(() => parseSenoteFile(bytes))).toBe('invalid');
  });

  test('fichiers invalides : erreur claire, jamais de plantage', () => {
    expect(code(() => parseSenoteFile(new Uint8Array([])))).toBe('not_senote');
    expect(code(() => parseSenoteFile(strToU8('%PDF-1.4 hello')))).toBe('not_senote');
    expect(code(() => parseSenoteFile(new Uint8Array([0x50, 0x4b, 1, 2, 3, 4, 5, 6])))).toBe('invalid'); // zip tronqué
    expect(code(() => parseSenoteFile(zip({ 'autre.txt': 'x' })))).toBe('not_senote');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': { format: 'autre', version: 1 } })))).toBe('not_senote');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': '{pas du json' })))).toBe('invalid');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest() })))).toBe('invalid'); // sans cahier
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest({ version: 'x' }), 'notebook.json': notebook() })))).toBe('invalid');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest(), 'notebook.json': '[1,2]' })))).toBe('invalid');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest(), 'notebook.json': { sections: [] } })))).toBe('invalid');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest(), 'notebook.json': { sections: [{ pages: 'x' }] } })))).toBe('invalid');
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest(), 'notebook.json': { sections: [{ pages: [3] }] } })))).toBe('invalid');
  });

  test('noms de médias hostiles ignorés (aucun chemin du fichier n’est utilisé)', () => {
    const bytes = zip({
      'manifest.json': manifest({ media: [{ file: 'media/img-../../x', type: 'image/png' }, { file: 'media/img-ok', type: 'text/html' }] }),
      'notebook.json': notebook(),
      'media/img-../../x': 'x',
      '../evil': 'x',
      'media/img-ok': 'x',
    });
    expect(parseSenoteFile(bytes).media.size).toBe(0);
  });

  test('taille excessive refusée avant décompression', () => {
    const big = zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest())), 'notebook.json': new Uint8Array(LIMITS.notebookJsonBytes + 1) });
    expect(code(() => parseSenoteFile(big))).toBe('too_big');
  });

  test('imbrication démesurée ou clé __proto__ : refusées', () => {
    let deep = {};
    const root = deep;
    for (let i = 0; i < 100; i += 1) deep = deep.x = {};
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest(), 'notebook.json': { sections: [{ pages: [{ deep: root }] }] } })))).toBe('invalid');
    const proto = '{"sections":[{"pages":[{"__proto__":{"polluted":1}}]}]}';
    expect(code(() => parseSenoteFile(zip({ 'manifest.json': manifest(), 'notebook.json': proto })))).toBe('invalid');
    expect({}.polluted).toBeUndefined();
  });

  test('nom de fichier', () => {
    expect(senoteFileName({ title: 'Maths / 2nde: "A"' })).toBe('Maths - 2nde- -A-.senote');
    expect(senoteFileName({})).toBe('Cahier.senote');
  });
});
