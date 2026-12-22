/**
 * Traits continus, en tirets ou pointillés. Le style est enregistré dans le trait (`dash`) ;
 * le motif est calculé ici, en unités de page, et sert à tous les rendus (écran, image, PDF).
 */
export const LINE_STYLES = [
  { id: 'solid', label: 'Continu' },
  { id: 'dashed', label: 'Tirets' },
  { id: 'dotted', label: 'Pointillés' },
];

export const isLineStyle = (id) => LINE_STYLES.some((s) => s.id === id);

/** Largeur dessinée : un point doit rester visible même à la pointe la plus fine. */
export const lineWidthOf = (stroke) => {
  const t = stroke?.thickness || 2;
  return stroke?.dash === 'dotted' ? Math.max(3.2, t * 1.7) : t;
};

/** [plein, vide] pour ce trait, ou null s'il est continu. Les bouts ronds font les points. */
export const dashPattern = (stroke) => {
  const t = stroke?.thickness || 2;
  if (stroke?.dash === 'dashed') return [Math.max(8, t * 3.5), Math.max(6, t * 2.5)];
  if (stroke?.dash === 'dotted') return [0.1, Math.max(7, lineWidthOf(stroke) * 2)];
  return null;
};
