/**
 * Plage de zoom (ticket .scratch/dezoom) : 100 % reste la taille habituelle ;
 * on peut dézoomer jusqu'à la moitié de la « page entière ».
 * - tablette : la page entière tient déjà dans l'écran à 100 % ;
 * - web : la page entière est la page qui tient en hauteur dans la colonne.
 */
export const DEZOOM_FLOOR = 0.5;

export const minZoomFor = (wholePageZoom = 1) => DEZOOM_FLOOR * Math.min(1, wholePageZoom || 1);

/** Facteur multiplicatif d'un Ctrl + molette (souris ou pincement du pavé tactile). */
export const wheelZoomFactor = (e) => {
  const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
  const dy = Math.max(-200, Math.min(200, e.deltaY * unit));
  return Math.exp(-dy * 0.0025);
};

/** Double tap : hors de 100 % → 100 % ; à 100 % → page entière (si elle diffère). */
export const doubleTapTarget = (zoom, wholePageZoom = 1) => {
  if (Math.abs(zoom - 1) > 0.01) return 1;
  return Math.abs(wholePageZoom - 1) > 0.01 ? wholePageZoom : 1;
};

/**
 * Borne le décalage d'une page dézoomée (limites incluses) et renvoie ce qui
 * dépasse : tiré au-delà du bord, ce surplus sert à tourner la page.
 */
export const clampDezoomOffset = (offset, { minX, maxX, minY, maxY }) => {
  const x = Math.min(Math.max(offset.x, Math.min(minX, maxX)), Math.max(minX, maxX));
  const y = Math.min(Math.max(offset.y, Math.min(minY, maxY)), Math.max(minY, maxY));
  return { offset: { x, y }, excess: { x: offset.x - x, y: offset.y - y } };
};

/** Pincement à deux doigts posés hors des pages (marges sur fond neutre). */
export const pinchDistance = (touches) =>
  Math.hypot(touches[1].clientX - touches[0].clientX, touches[1].clientY - touches[0].clientY);

/* ── Zoom de toute la scène (ticket .scratch/zoom-scene) ── */

/** Marge de fond autour de la feuille : 8 px jusqu'à 100 %, puis jusqu'à 24 px quand on zoome. */
export const sceneMargin = (zoom) => (zoom <= 1 ? 8 : 8 + 16 * Math.min(1, (zoom - 1) / 0.25));

/**
 * Bornes du décalage d'une feuille par rapport à sa position de base (coin
 * haut-gauche `baseLeft`, `baseTop`). Plus petite que l'écran sur un axe : elle
 * reste dans l'écran ; plus grande : on peut découvrir la marge de fond, pas plus.
 */
export const sceneOffsetLimits = ({ stageW, stageH, pageW, pageH, baseLeft, baseTop, zoom }) => {
  const m = sceneMargin(zoom);
  const axis = (S, P, base) => {
    const a = m - base;
    const b = S - m - P - base;
    return [Math.min(a, b), Math.max(a, b)];
  };
  const [minX, maxX] = axis(stageW, pageW, baseLeft);
  const [minY, maxY] = axis(stageH, pageH, baseTop);
  return { minX, maxX, minY, maxY };
};

/** Agrandissement de rapport `ratio` autour du point `focal` : nouvelle position d'un point `p`. */
export const scaleAbout = (p, focal, ratio) => focal + (p - focal) * ratio;
