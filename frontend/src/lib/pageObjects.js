import { PAGE_H, PAGE_W } from './pageDimensions';
import { makeId } from './id';

/**
 * Objets posés sur une page (Notes+) : images et stickers (`images`), caches de révision (`masks`),
 * marge (`margin`). Coordonnées dans le repère de la page, comme les traits et les textes.
 */
export const MARGIN_RATIO = 0.27;
export const MIN_OBJECT = 36;
export const MASK_COLORS = ['#4f46e5', '#0f766e', '#be123c', '#b45309', '#374151'];
export const MAX_IMAGE_SIDE = 1600;

export const marginBand = (side) => {
  if (side !== 'left' && side !== 'right') return null;
  const w = PAGE_W * MARGIN_RATIO;
  return { x: side === 'left' ? 0 : PAGE_W - w, y: 0, w, h: PAGE_H };
};

/** Image centrée, au plus 45 % de la largeur et 40 % de la hauteur de la page. */
export const createImageObject = (src, naturalW, naturalH, offset = 0, frac = 0.45) => {
  const ratio = naturalW > 0 && naturalH > 0 ? naturalW / naturalH : 1;
  let w = PAGE_W * frac;
  let h = w / ratio;
  if (h > PAGE_H * 0.4) {
    h = PAGE_H * 0.4;
    w = h * ratio;
  }
  return { id: makeId('im'), src, x: (PAGE_W - w) / 2 + offset, y: (PAGE_H - h) / 3 + offset, w, h };
};

export const createMask = (index = 0) => ({
  id: makeId('mk'),
  x: PAGE_W * 0.18,
  y: PAGE_H * 0.25 + index * 24,
  w: PAGE_W * 0.64,
  h: 64,
  hidden: true,
  color: MASK_COLORS[index % MASK_COLORS.length],
});

/** Redimensionne un objet par son coin bas-droit (proportionnel pour une image), dans la page. */
export const resizeObject = (o, dw, dh, keepRatio) => {
  let w = Math.max(MIN_OBJECT, o.w + dw);
  let h = Math.max(MIN_OBJECT, o.h + dh);
  if (keepRatio) {
    const ratio = o.w / o.h;
    h = Math.max(MIN_OBJECT, w / ratio);
    w = h * ratio;
  }
  w = Math.min(w, PAGE_W - o.x);
  h = Math.min(h, PAGE_H - o.y);
  if (keepRatio) {
    const ratio = o.w / o.h;
    if (w / h > ratio) w = h * ratio;
    else h = w / ratio;
  }
  return { ...o, w, h };
};

export const moveObject = (o, dx, dy) => ({
  ...o,
  x: Math.min(Math.max(0, o.x + dx), PAGE_W - o.w),
  y: Math.min(Math.max(0, o.y + dy), PAGE_H - o.h),
});

/** Tous les caches de la page : révélés ou masqués d'un coup. */
export const setAllMasks = (masks, hidden) => (masks || []).map((m) => (m.hidden === hidden ? m : { ...m, hidden }));
