import { countByRank, facets, filterDocs, groupDocs, RANGS, rankForClass, rankOf } from './rangement';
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
  expect(found).toEqual({ cfee: [], college: ['e'], bfem: [], lycee: [], bac: ['a', 'b', 'c'], universite: ['d'] });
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
  expect(facets(docs)).toEqual({ annees: [2025, 2024], genres: ['sujet', 'corrige', 'cours'], series: ['S1', 'S2'] });
  expect(countByRank(docs)).toEqual({ all: 3, bac: 2, bfem: 1 });
});
