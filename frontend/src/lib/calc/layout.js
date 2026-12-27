/** Taille de la calculatrice et place du bouton de couleur à côté d'elle. Calculs purs. */

/** Proportions de la coque (907 × 1912 sur la photo, comme BODY dans faceplate.jsx). */
const BODY_RATIO = 1912 / 907;
/** Taille d'origine, la même sur tous les appareils. Sur un écran trop bas, elle dépasse et se fait glisser. */
export const WIDTH = 240;
/** Bornes du redimensionnement par le coin : en dessous, les inscriptions ne se lisent plus. */
export const MIN_WIDTH = 200;
export const MAX_WIDTH = 440;
/** Marges prises à l'écran : la coque et la croix qui dépasse de son coin. */
const EDGE = 32;
/** Le petit bouton ou son menu (32 px), et l'écart avec la coque. */
const NEED = 44;

export const fitSize = (screen, wanted = null) => {
  const chosen = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, wanted ?? WIDTH));
  const width = Math.round(Math.min(chosen, screen.width - EDGE));
  return { width, height: Math.round(width * BODY_RATIO) };
};

const fits = (at, size, screen) => ({
  left: at.x >= NEED,
  right: screen.width - at.x - size.width >= NEED,
});

/**
 * Largeur voulue quand on tire le coin bas droit de (dx, dy) : la coque garde ses proportions, le coin suit
 * au mieux le doigt. `at` reste fixe, et le coin ne sort pas de l'écran.
 */
export const widthFromCorner = (start, dx, dy, at, screen) => {
  const wanted = start + (dx + dy * BODY_RATIO) / (1 + BODY_RATIO * BODY_RATIO);
  const room = Math.min(screen.width - at.x - 8, (screen.height - at.y - 8) / BODY_RATIO);
  // Déjà plus grande que la place (écran bas) : elle peut rétrécir, pas grandir.
  return Math.round(Math.max(MIN_WIDTH, Math.min(wanted, MAX_WIDTH, Math.max(room, start))));
};

/** Côté du bouton ; celui d'avant est gardé tant qu'il reste de la place. */
export const dockSide = (at, size, screen, previous) => {
  const free = fits(at, size, screen);
  if (free[previous]) return previous;
  return free.right && !free.left ? 'right' : 'left';
};

/** Décale la coque juste assez pour qu'un des deux côtés reçoive le bouton. */
export const roomForDock = (at, size, screen) => {
  const free = fits(at, size, screen);
  if (free.left || free.right) return at;
  const other = screen.width - size.width - NEED;
  return { x: Math.abs(at.x - NEED) <= Math.abs(at.x - other) ? NEED : other, y: at.y };
};
