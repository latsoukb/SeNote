/**
 * Géométrie du Split, sans React : fenêtre flottante, redimensionnement par le haut et par le
 * bord gauche et par le coin. Toutes les fonctions sont pures et testées.
 */

/** Marge minimale à l'écran (px). */
export const SCREEN_MARGIN = 8;
export const MIN_FLOAT_W = 240;
export const MIN_FLOAT_H = 280;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Fenêtre flottante par défaut : à droite, pleine hauteur utile, sans recouvrir la barre du haut. */
export const defaultFloat = (vw, vh) => {
  const w = Math.round(clamp(vw * 0.42, MIN_FLOAT_W, 480));
  const h = Math.round(clamp(vh * 0.7, MIN_FLOAT_H, vh - 2 * SCREEN_MARGIN));
  return { x: Math.max(SCREEN_MARGIN, vw - w - 24), y: Math.max(SCREEN_MARGIN, Math.round((vh - h) / 2)), w, h };
};

/** Garde la fenêtre entièrement visible et à une taille raisonnable (aussi après rotation). */
export const clampFloat = (r, vw, vh) => {
  const w = clamp(r.w, MIN_FLOAT_W, vw - 2 * SCREEN_MARGIN);
  const h = clamp(r.h, MIN_FLOAT_H, vh - 2 * SCREEN_MARGIN);
  return {
    x: clamp(r.x, SCREEN_MARGIN, vw - w - SCREEN_MARGIN),
    y: clamp(r.y, SCREEN_MARGIN, vh - h - SCREEN_MARGIN),
    w,
    h,
  };
};

/** Largeur minimale laissée au cahier quand on lui fait de la place à côté du document. */
export const MIN_PAGE_W = 360;

/**
 * La place à réserver au bord de l'écran pour que le cahier soit À CÔTÉ du document et non dessous :
 * `{ left, right }` en px. Rien si la fenêtre est au milieu ou s'il ne resterait pas assez pour écrire.
 */
export const roomBeside = (r, vw) => {
  const none = { left: 0, right: 0 };
  if (r.x >= vw / 2 - SCREEN_MARGIN) return r.x >= MIN_PAGE_W ? { left: 0, right: Math.round(vw - r.x) } : none;
  if (r.x + r.w <= vw / 2 + SCREEN_MARGIN) return vw - r.x - r.w >= MIN_PAGE_W ? { left: Math.round(r.x + r.w), right: 0 } : none;
  return none;
};

/** Redimensionnement par le haut : le bas reste fixe, la hauteur change. */
export const resizeFromTop = (r, dy, vh) => {
  const bottom = r.y + r.h;
  const y = clamp(r.y + dy, SCREEN_MARGIN, bottom - MIN_FLOAT_H);
  return clampFloat({ ...r, y, h: bottom - y }, Infinity, vh);
};

/** Redimensionnement par le bord gauche : le bord droit reste fixe, la largeur change. */
export const resizeFromLeft = (r, dx, vw) => {
  const right = r.x + r.w;
  const x = clamp(r.x + dx, SCREEN_MARGIN, right - MIN_FLOAT_W);
  return clampFloat({ ...r, x, w: right - x }, vw, Infinity);
};

/** Redimensionnement par le coin bas droit : le coin haut gauche reste fixe. */
export const resizeFromCorner = (r, dx, dy, vw, vh) =>
  clampFloat(
    {
      ...r,
      w: clamp(r.w + dx, MIN_FLOAT_W, vw - SCREEN_MARGIN - r.x),
      h: clamp(r.h + dy, MIN_FLOAT_H, vh - SCREEN_MARGIN - r.y),
    },
    vw,
    vh
  );
