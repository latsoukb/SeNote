/** Cadre tracé sur une page avec l'outil « Écriture → texte » : la page l'émet, l'éditeur l'écoute. */
const listeners = new Set();
export const onRegion = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const emitRegion = (pageId, rect) => listeners.forEach((fn) => fn(pageId, rect));
