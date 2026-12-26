/** Rangement de la Bibliothèque : niveau, puis matière, puis année ; à l'université, filière, cycle, matière. */
export const RANGS = [
  { id: 'elementaire', label: 'Élémentaire' },
  { id: 'cfee', label: 'CFEE' },
  { id: 'college', label: 'Collège' },
  { id: 'bfem', label: 'BFEM' },
  { id: 'lycee', label: 'Lycée' },
  { id: 'bac', label: 'Bac' },
  { id: 'universite', label: 'Université' },
];
export const rangLabel = (id) => RANGS.find((r) => r.id === id)?.label || id;

export const GENRES = { sujet: 'Sujet', corrige: 'Corrigé', cours: 'Cours', fascicule: 'Fascicule', exercices: 'Exercices', article: 'Article de revue', these: 'Thèse ou mémoire' };
export const genreLabel = (id) => GENRES[id] || 'Document';

/** Le rang d'un document : annoncé par le catalogue, sinon déduit de ses classes. */
export const rankOf = (doc) => {
  if (RANGS.some((r) => r.id === doc.niveau)) return doc.niveau;
  const n = doc.niveaux || [];
  if (n.includes('tle')) return 'bac';
  if (n.some((x) => x === '2nde' || x === '1re')) return 'lycee';
  return 'college';
};

export const CLASSES = ['ci', 'cp', 'ce1', 'ce2', 'cm1', 'cm2', '6e', '5e', '4e', '3e', '2nde', '1re', 'tle'];
export const classeLabel = (id) => (id === 'tle' ? 'Terminale' : /^\d/.test(id) ? id : id.toUpperCase());

/** Les niveaux qu'une classe fait apparaître : une 3e est au Collège et au BFEM, une Terminale au Lycée et au Bac. */
const RANKS_OF_CLASS = {
  ci: ['elementaire'], cp: ['elementaire'], ce1: ['elementaire'], ce2: ['elementaire'], cm1: ['elementaire'], cm2: ['elementaire', 'cfee'],
  '6e': ['college'], '5e': ['college'], '4e': ['college'], '3e': ['college', 'bfem'],
  '2nde': ['lycee'], '1re': ['lycee'], tle: ['lycee', 'bac'],
};
export const ranksOf = (doc) => (doc.niveau !== 'universite' && RANKS_OF_CLASS[doc.classe]) || [rankOf(doc)];

/** Rang proposé à l'ouverture, d'après la classe choisie pour SeNia. */
export const rankForClass = (level) =>
  /^(l[123]|m[12]|doctorat)$/.test(level)
    ? 'universite'
    : { ci: 'elementaire', cp: 'elementaire', ce1: 'elementaire', ce2: 'elementaire', cm1: 'elementaire', cm2: 'cfee', '6e': 'college', '5e': 'college', '4e': 'college', '3e': 'bfem', '2nde': 'lycee', '1re': 'lycee', tle: 'bac' }[level] || 'bac';

export const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const haystack = new WeakMap();
const textOf = (doc, matieres) => {
  let t = haystack.get(doc);
  if (t === undefined) {
    t = ` ${fold([doc.titre, matieres[doc.matiere], doc.matiere, doc.annee, doc.serie, doc.source, doc.filiere, genreLabel(doc.genre), doc.classe && classeLabel(doc.classe), rangLabel(rankOf(doc))].filter(Boolean).join(' '))}`;
    haystack.set(doc, t);
  }
  return t;
};

/** Les séries d'un document : « S1A, S2A » en compte deux. */
export const seriesOf = (doc) => String(doc.serie || '').split(',').map((s) => s.trim()).filter(Boolean);

/** Les filtres, du plus précis au plus large : c'est l'ordre dans lequel on les lâche. */
const VALUES = {
  serie: seriesOf,
  classe: (d) => (d.classe ? [d.classe] : []),
  filiere: (d) => (d.filiere ? [d.filiere] : []),
  annee: (d) => (d.annee ? [d.annee] : []),
  genre: (d) => (GENRES[d.genre] ? [d.genre] : []),
  matiere: (d) => [d.matiere],
};

const ORDER = {
  serie: (a, b) => a.localeCompare(b, 'fr', { numeric: true }),
  classe: (a, b) => CLASSES.indexOf(a) - CLASSES.indexOf(b),
  annee: (a, b) => b - a,
  genre: (a, b) => Object.keys(GENRES).indexOf(a) - Object.keys(GENRES).indexOf(b),
};

/** Nombre de documents par niveau, et au total (`all`). */
export const countByRank = (docs) =>
  docs.reduce(
    (n, d) => ranksOf(d).reduce((m, r) => ({ ...m, [r]: (m[r] || 0) + 1 }), n),
    { all: docs.length }
  );

/** Tous les mots tapés doivent commencer un mot du document. Un filtre à 'all' laisse tout voir. */
export const filterDocs = (docs, matieres, { q = '', rang = 'all', ...filters } = {}) => {
  const words = fold(q).split(' ').filter(Boolean);
  const active = Object.entries(filters).filter(([, value]) => value !== 'all');
  return docs.filter(
    (d) =>
      (rang === 'all' || ranksOf(d).includes(rang)) &&
      active.every(([key, value]) => VALUES[key](d).includes(value)) &&
      words.every((w) => textOf(d, matieres).includes(` ${w}`))
  );
};

/**
 * Les choix proposés par chaque filtre : seulement ceux qui, avec la recherche, le niveau et les
 * AUTRES filtres, gardent au moins un document. Aucun choix affiché ne mène à une liste vide.
 */
export const optionsFor = (docs, matieres, selection) =>
  Object.fromEntries(
    Object.entries(VALUES).map(([key, of]) => {
      const found = [...new Set(filterDocs(docs, matieres, { ...selection, [key]: 'all' }).flatMap(of))];
      const byName = (a, b) => String(matieres[a] || a).localeCompare(String(matieres[b] || b), 'fr');
      return [key, found.sort(ORDER[key] || byName)];
    })
  );

/**
 * Une recherche qui contredit les filtres les lâche, un à un, jusqu'à montrer des documents.
 * La sélection est rendue telle quelle si elle en montre déjà, ou si le mot n'existe nulle part.
 */
export const settle = (docs, matieres, selection) => {
  if (filterDocs(docs, matieres, selection).length || !filterDocs(docs, matieres, { q: selection.q }).length) return selection;
  const next = { ...selection };
  for (const key of [...Object.keys(VALUES), 'rang']) {
    next[key] = 'all';
    if (filterDocs(docs, matieres, next).length) break;
  }
  return next;
};

/**
 * Sections repliables, dans l'ordre : `{ key, titre, count, years: [{ annee, docs }] }`.
 * Le titre dit le niveau (quand on les montre tous), la filière et le cycle (université), puis la matière.
 */
export const groupDocs = (docs, matieres, showRank = false, selected = 'all') => {
  const groups = new Map();
  docs.forEach((d) => {
    const rang = selected === 'all' ? rankOf(d) : selected;
    const parts = [
      showRank ? rangLabel(rang) : null,
      rang === 'universite' ? d.filiere : null,
      rang === 'universite' ? d.cycle : null,
      rang === 'universite' && d.filiere === matieres[d.matiere] ? null : matieres[d.matiere] || d.matiere,
    ].filter(Boolean);
    const key = [rang, d.filiere, d.cycle, d.matiere].join('|');
    if (!groups.has(key)) groups.set(key, { key, rang, titre: parts.join(' · '), count: 0, byYear: new Map() });
    const g = groups.get(key);
    const annee = d.annee || 0;
    if (!g.byYear.has(annee)) g.byYear.set(annee, []);
    g.byYear.get(annee).push(d);
    g.count += 1;
  });
  const order = (g) => RANGS.findIndex((r) => r.id === g.rang);
  return [...groups.values()]
    .sort((a, b) => order(a) - order(b) || a.titre.localeCompare(b.titre, 'fr'))
    .map(({ byYear, ...g }) => ({
      ...g,
      years: [...byYear.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([annee, list]) => ({ annee, docs: [...list].sort((a, b) => a.titre.localeCompare(b.titre, 'fr', { numeric: true })) })),
    }));
};
