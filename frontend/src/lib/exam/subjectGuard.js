/**
 * Règles du sujet pendant l'épreuve : le sujet occupe les premières pages du cahier et le reste
 * de la copie vient après. Fonctions pures, testées.
 */

/** Nombre de pages du sujet. Une session ancienne (sans ce champ) : la première page. */
export const subjectPageCount = (session) =>
  Number.isFinite(session?.subjectPages) && session.subjectPages > 0 ? session.subjectPages : 1;

/**
 * Mode d'ajout d'une page (`end`, `before`, `after`) : une page qui tomberait dans le sujet
 * est ajoutée à la fin de la copie, jamais au milieu du sujet.
 */
export const safeAddMode = (mode, currentIdx, subjectPages) => {
  if (mode === 'end') return 'end';
  const position = mode === 'before' ? currentIdx : currentIdx + 1;
  return position < subjectPages ? 'end' : mode;
};

/** Insertion depuis une miniature : vrai si elle tomberait dans le sujet. */
export const insertsIntoSubject = (idx, position, subjectPages) =>
  (position === 'before' ? idx : idx + 1) < subjectPages;

/** Une page du sujet ne se supprime pas pendant l'épreuve. */
export const isSubjectPage = (idx, subjectPages) => idx < subjectPages;
