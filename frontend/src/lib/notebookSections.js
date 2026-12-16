import { newPage } from '../mock/mock';

export const newSection = (title = 'Onglet 1', pages = null, pageTemplate = 'seyes') => ({
  id: `sec-${Math.random().toString(36).slice(2, 10)}`,
  title,
  pages: pages?.length ? pages : [newPage(pageTemplate)],
});

export const ensureNotebookSections = (nb) => {
  if (!nb) return nb;
  if (nb.sections?.length) return nb;
  const pages = nb.pages?.length ? nb.pages : [newPage(nb.pageTemplate || 'seyes')];
  return {
    ...nb,
    sections: [newSection('Onglet 1', pages)],
  };
};

export const getNotebookSections = (nb) => ensureNotebookSections(nb).sections;

export const countNotebookPages = (nb) =>
  getNotebookSections(nb).reduce((n, s) => n + s.pages.length, 0);

export const getAllNotebookPages = (nb) =>
  getNotebookSections(nb).flatMap((s) => s.pages);

/** Synchroniser tous les cahiers de l'utilisateur vers Drive. */
export const shouldSyncNotebookToDrive = () => true;

/** @deprecated utiliser shouldSyncNotebookToDrive */
export const notebookHasContent = (nb) =>
  getAllNotebookPages(ensureNotebookSections(nb)).some(
    (p) =>
      (p.strokes?.length ?? 0) > 0 ||
      (p.textBoxes?.length ?? 0) > 0 ||
      (p.instruments?.length ?? 0) > 0 ||
      Boolean(p.pdfBackground)
  );

export const findSectionByPageId = (nb, pageId) => {
  for (const section of getNotebookSections(nb)) {
    if (section.pages.some((p) => p.id === pageId)) return section;
  }
  return null;
};

/** Toutes les pages d'un cahier, intercalaires à la suite, dans l'ordre de lecture. */
export const flattenPages = (sections) => (sections || []).flatMap((s) => s.pages || []);

/** Où se trouve une page : son intercalaire et sa place dans cet intercalaire. */
export const locatePage = (sections, pageId) => {
  for (const section of sections || []) {
    const idx = (section.pages || []).findIndex((p) => p.id === pageId);
    if (idx >= 0) return { section, idx };
  }
  return null;
};

/**
 * Place un nouvel intercalaire dans un cahier.
 * `position` : { kind: 'start' } | { kind: 'end' } | { kind: 'after', pageId }.
 * Après une page au milieu d'un intercalaire, celui-ci est coupé en deux : la suite
 * garde le même titre. Renvoie les nouveaux intercalaires et le rang (à partir de 0,
 * toutes pages confondues) de la première page insérée.
 */
export const insertSection = (sections, newSection, position, makeId = () => `sec-${Math.random().toString(36).slice(2, 10)}`) => {
  const list = sections || [];
  const flatBefore = (upTo) => list.slice(0, upTo).reduce((n, s) => n + (s.pages?.length || 0), 0);

  if (position?.kind === 'start') return { sections: [newSection, ...list], firstPageIndex: 0 };

  if (position?.kind === 'after') {
    const at = locatePage(list, position.pageId);
    if (at) {
      const secIdx = list.indexOf(at.section);
      const head = at.section.pages.slice(0, at.idx + 1);
      const tail = at.section.pages.slice(at.idx + 1);
      const first = flatBefore(secIdx) + head.length;
      if (!tail.length) {
        return { sections: [...list.slice(0, secIdx + 1), newSection, ...list.slice(secIdx + 1)], firstPageIndex: first };
      }
      return {
        sections: [
          ...list.slice(0, secIdx),
          { ...at.section, pages: head },
          newSection,
          { ...at.section, id: makeId(), pages: tail },
          ...list.slice(secIdx + 1),
        ],
        firstPageIndex: first,
      };
    }
  }
  // fin (ou page introuvable : on n'invente pas d'endroit, on ajoute à la fin)
  return { sections: [...list, newSection], firstPageIndex: flatBefore(list.length) };
};
