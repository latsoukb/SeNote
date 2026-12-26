import { countByRank, optionsFor, settle, filterDocs, groupDocs, RANGS, rankForClass, rankOf } from './rangement';
import { sanitize } from './catalogue';

const matieres = { maths: 'Mathématiques', 'histoire-geo': 'Histoire-Géographie', lettres: 'Lettres' };
const doc = (id, extra) => ({ id, titre: id, niveau: 'bac', matiere: 'maths', annee: 2025, genre: 'sujet', source: 'Office du Bac', ...extra });
const docs = [
  doc('a', { titre: 'Sujet Bac 2025 · Mathématiques · série S2', serie: 'S2' }),
  doc('b', { titre: 'Corrigé Bac 2026 · Mathématiques', annee: 2026, genre: 'corrige' }),
  doc('c', { matiere: 'histoire-geo' }),
  doc('d', { niveau: 'universite', matiere: 'lettres', genre: 'article', filiere: 'Lettres et sciences humaines', cycle: 'Recherche', source: 'Annales FLSH (UCAD)' }),
  doc('e', { niveau: undefined, niveaux: ['3e'] }),
];
const ids = (list) => list.map((d) => d.id);

test('chaque niveau ne montre que ses documents', () => {
  const found = Object.fromEntries(RANGS.map((r) => [r.id, ids(filterDocs(docs, matieres, { rang: r.id }))]));
  expect(found).toEqual({ elementaire: [], cfee: [], college: [], bfem: ['e'], lycee: [], bac: ['a', 'b', 'c'], universite: ['d'] });
});

test('chaque matière se filtre', () => {
  Object.keys(matieres).forEach((m) => filterDocs(docs, matieres, { matiere: m }).forEach((d) => expect(d.matiere).toBe(m)));
  expect(ids(filterDocs(docs, matieres, { matiere: 'histoire-geo' }))).toEqual(['c']);
});

test('la recherche ignore accents et majuscules et exige tous les mots, en début de mot', () => {
  expect(ids(filterDocs(docs, matieres, { q: 'MATHS s2 2025' }))).toEqual(['a']);
  expect(ids(filterDocs(docs, matieres, { q: 'corrige math' }))).toEqual(['b']);
  expect(ids(filterDocs(docs, matieres, { q: 'geographie' }))).toEqual(['c']);
  expect(ids(filterDocs(docs, matieres, { q: 'flsh' }))).toEqual(['d']);
  expect(ids(filterDocs(docs, matieres, { q: 'orrige' }))).toEqual([]);
});

test('rangement : matière puis année, la plus récente d’abord ; université par filière et cycle', () => {
  const groups = groupDocs(filterDocs(docs, matieres, { rang: 'bac' }), matieres);
  expect(groups.map((g) => g.titre)).toEqual(['Histoire-Géographie', 'Mathématiques']);
  expect(groups[1].years.map((y) => y.annee)).toEqual([2026, 2025]);
  expect(groupDocs([docs[3]], matieres, true)[0].titre).toBe('Université · Lettres et sciences humaines · Recherche · Lettres');
});

test('niveau proposé d’après la classe', () => {
  expect(rankForClass('3e')).toBe('bfem');
  expect(rankForClass('tle')).toBe('bac');
  expect(rankForClass(undefined)).toBe('bac');
  expect(rankOf({ niveaux: ['1re'] })).toBe('lycee');
});

test('le catalogue écarte tout document sans source, licence, matière connue ou gratuité', () => {
  const ok = { id: 'x', titre: 't', fichier: 'documents/x.pdf', source: 's', matiere: 'maths', licence: { type: 'sujet-officiel' }, prix: { gratuit: true } };
  const bad = [{ source: '' }, { licence: { type: 'libre' } }, { matiere: 'inconnue' }, { prix: { gratuit: false } }, { fichier: '' }];
  const clean = sanitize({ matieres: { maths: 'Mathématiques' }, documents: [ok, ...bad.map((b) => ({ ...ok, ...b }))] });
  expect(clean.documents).toEqual([ok]);
  expect(clean.matieres[0]).toMatchObject({ id: 'maths', libelle: 'Mathématiques' });
  expect(sanitize(null)).toBeNull();
});

test('filtres année, type et série, compteurs par niveau', () => {
  const docs = [
    { id: 'a', titre: 'A', niveau: 'bac', matiere: 'maths', annee: 2025, genre: 'sujet', serie: 'S1, S2' },
    { id: 'b', titre: 'B', niveau: 'bac', matiere: 'maths', annee: 2024, genre: 'corrige', serie: 'S2' },
    { id: 'c', titre: 'C', niveau: 'bfem', matiere: 'maths', annee: 2024, genre: 'cours' },
  ];
  const ids = (f) => filterDocs(docs, {}, f).map((d) => d.id);
  expect(ids({ annee: 2024 })).toEqual(['b', 'c']);
  expect(ids({ genre: 'sujet' })).toEqual(['a']);
  expect(ids({ serie: 'S1' })).toEqual(['a']);
  expect(ids({ serie: 'S2', annee: 2024 })).toEqual(['b']);
  const o = optionsFor(docs, {}, {});
  expect([o.annee, o.genre, o.serie]).toEqual([[2025, 2024], ['sujet', 'corrige', 'cours'], ['S1', 'S2']]);
  expect(countByRank(docs)).toEqual({ all: 3, bac: 2, bfem: 1 });
});

const classes = [
  doc('p', { niveau: 'elementaire', classe: 'cm1' }),
  doc('q', { niveau: 'cfee', classe: 'cm2' }),
  doc('r', { niveau: 'bfem', classe: '3e' }),
  doc('t', { classe: 'tle', serie: 'S1' }),
  doc('u', { niveau: 'lycee', classe: '1re', serie: 'S2' }),
];

test('chaque document compte une seule fois : la somme des niveaux égale « Tous »', () => {
  expect(classes.map(rankOf)).toEqual(['elementaire', 'cfee', 'bfem', 'bac', 'lycee']);
  const { all, ...byLevel } = countByRank(classes);
  expect(Object.values(byLevel).reduce((x, y) => x + y, 0)).toBe(all);
  // Une ancienne étiquette « lycée » sur une Terminale ne la compte pas ailleurs qu'au Bac.
  expect(rankOf(doc('z', { niveau: 'lycee', classe: 'tle' }))).toBe('bac');
});

test('aucun choix proposé ne mène à une liste vide, et une recherche contradictoire lâche les filtres', () => {
  const lycee = { rang: 'lycee', serie: 'S2' };
  expect(optionsFor(classes, {}, lycee).classe).toEqual(['1re']);
  const asked = { q: 'bfem', rang: 'bac', serie: 'S1', classe: 'all' };
  const found = settle(classes, {}, { ...asked, q: '3e' });
  expect(ids(filterDocs(classes, {}, found))).toEqual(['r']);
  expect(found.rang).toBe('all');
  const nothing = { q: 'zzz', rang: 'bac' };
  expect(settle(classes, {}, nothing)).toBe(nothing);
});

test('catalogue réel : chaque combinaison de filtres affichée contient des documents', () => {
  const file = process.env.SENOTE_CATALOGUE;
  if (!file) return;
  const data = sanitize(JSON.parse(require('fs').readFileSync(file, 'utf8')));
  const names = Object.fromEntries(data.matieres.map((m) => [m.id, m.libelle]));
  const report = {};
  let checked = 0;
  const empty = [];
  const check = (selection) => {
    checked += 1;
    const n = filterDocs(data.documents, names, selection).length;
    if (!n) empty.push(selection);
    return n;
  };
  const ranks = countByRank(data.documents);
  RANGS.filter((r) => ranks[r.id]).forEach((r) => {
    const base = { rang: r.id };
    report[r.id] = { total: check(base) };
    // Un puis deux filtres, comme on les touche à l'écran : le second est choisi parmi ce que le premier laisse.
    Object.entries(optionsFor(data.documents, names, base)).forEach(([key, values]) => {
      values.forEach((value) => {
        const one = { ...base, [key]: value };
        (report[r.id][key] ||= {})[value] = check(one);
        Object.entries(optionsFor(data.documents, names, one)).forEach(([second, more]) => {
          if (second !== key) more.forEach((v) => check({ ...one, [second]: v }));
        });
      });
    });
  });
  expect(empty).toEqual([]);
  require('fs').writeFileSync(`${file}.rapport.json`, JSON.stringify({ checked, report }, null, 1));
});
