/**
 * Géométrie du Split, sans React : fenêtre flottante, redimensionnement par le haut et par le
 * bord gauche, rangement sur un bord de l'écran. Toutes les fonctions sont pures et testées.
 */

/** Distance au bord (px) sous laquelle un panneau lâché se range sur ce bord. */
export const DOCK_EDGE = 28;
/** Marge minimale à l'écran (px). */
export const SCREEN_MARGIN = 8;
export const MIN_FLOAT_W = 240;
export const MIN_FLOAT_H = 280;
/** Largeur du panneau (en fraction de l'écran) sous laquelle le séparateur range le panneau. */
export const COLLAPSE_FRACTION = 0.12;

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

/** Bord vers lequel le doigt pousse (null si on est loin des deux bords). */
export const edgeAt = (x, vw) => {
  if (x < DOCK_EDGE) return 'left';
  if (x > vw - DOCK_EDGE) return 'right';
  return null;
};

/**
 * Fin d'un glisser de fenêtre flottante. Lâchée contre un bord : rangée sur ce bord.
 * Sinon : elle reste flottante, à l'endroit où on l'a lâchée.
 */
export const settleFloat = (r, pointerX, vw, vh) => {
  const side = edgeAt(pointerX, vw);
  if (side) return { view: 'docked', side };
  return { view: 'floating', float: clampFloat(r, vw, vh) };
};

/**
 * Fin d'un glisser de panneau accroché (séparateur, ou en-tête). Le séparateur, tiré jusqu'au
 * bord, range le panneau. `paneFraction` : largeur du panneau en fraction de l'écran.
 */
export const dividerCollapses = (paneFraction) => paneFraction < COLLAPSE_FRACTION;

/**
 * En-tête d'un panneau accroché, lâché hors du panneau : il devient une fenêtre flottante
 * posée sous le doigt (le point de prise reste sous le doigt).
 */
export const detachedFloat = (pointer, grab, vw, vh) => {
  const base = defaultFloat(vw, vh);
  return clampFloat({ ...base, x: pointer.x - grab.x, y: pointer.y - grab.y }, vw, vh);
};
