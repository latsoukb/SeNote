/** Rangement de la Bibliothèque : niveau, puis matière, puis année ; à l'université, filière, cycle, matière. */
export const RANGS = [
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

/** Rang proposé à l'ouverture, d'après la classe choisie pour SeNia. */
export const rankForClass = (level) =>
  ({ '6e': 'college', '5e': 'college', '4e': 'college', '3e': 'bfem', '2nde': 'lycee', '1re': 'lycee', tle: 'bac' })[level] || 'bac';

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
    t = ` ${fold([doc.titre, matieres[doc.matiere], doc.matiere, doc.annee, doc.serie, doc.source, doc.filiere, genreLabel(doc.genre), rangLabel(rankOf(doc))].filter(Boolean).join(' '))}`;
    haystack.set(doc, t);
  }
  return t;
};

/** Les séries d'un document : « S1A, S2A » en compte deux. */
export const seriesOf = (doc) => String(doc.serie || '').split(',').map((s) => s.trim()).filter(Boolean);

/** Années, natures et séries présentes dans ces documents, pour proposer seulement des filtres utiles. */
export const facets = (docs) => ({
  annees: [...new Set(docs.map((d) => d.annee).filter(Boolean))].sort((a, b) => b - a),
  genres: Object.keys(GENRES).filter((g) => docs.some((d) => d.genre === g)),
  series: [...new Set(docs.flatMap(seriesOf))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })),
});

/** Nombre de documents par niveau, et au total (`all`). */
export const countByRank = (docs) =>
  docs.reduce((n, d) => ({ ...n, [rankOf(d)]: (n[rankOf(d)] || 0) + 1 }), { all: docs.length });

/** Tous les mots tapés doivent commencer un mot du document. Un filtre à 'all' laisse tout voir. */
export const filterDocs = (docs, matieres, { q = '', rang = 'all', matiere = 'all', annee = 'all', genre = 'all', serie = 'all' } = {}) => {
  const words = fold(q).split(' ').filter(Boolean);
  return docs.filter(
    (d) =>
      (rang === 'all' || rankOf(d) === rang) &&
      (matiere === 'all' || d.matiere === matiere) &&
      (annee === 'all' || d.annee === annee) &&
      (genre === 'all' || d.genre === genre) &&
      (serie === 'all' || seriesOf(d).includes(serie)) &&
      words.every((w) => textOf(d, matieres).includes(` ${w}`))
  );
};

/**
 * Sections repliables, dans l'ordre : `{ key, titre, count, years: [{ annee, docs }] }`.
 * Le titre dit le niveau (quand on les montre tous), la filière et le cycle (université), puis la matière.
 */
export const groupDocs = (docs, matieres, showRank = false) => {
  const groups = new Map();
  docs.forEach((d) => {
    const rang = rankOf(d);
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
