/** Taille de la calculatrice et place du bouton de couleur à côté d'elle. Calculs purs. */

/** Proportions de la coque (907 × 1912 sur la photo, comme BODY dans faceplate.jsx). */
const BODY_RATIO = 1912 / 907;
/** La même taille sur tous les appareils. Sur un écran trop bas, elle dépasse et se fait glisser. */
const WIDTH = 240;
/** Marges prises à l'écran : la coque et la croix qui dépasse de son coin. */
const EDGE = 32;
/** Le petit bouton ou son menu (32 px), et l'écart avec la coque. */
const NEED = 44;

export const fitSize = (screen) => {
  const width = Math.min(WIDTH, screen.width - EDGE);
  return { width, height: Math.round(width * BODY_RATIO) };
};

const fits = (at, size, screen) => ({
  left: at.x >= NEED,
  right: screen.width - at.x - size.width >= NEED,
});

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
