/** Taille de la calculatrice et place des réglages (couleur, taille) autour d'elle. Calculs purs. */
export const MIN_SCALE = 0.6;
export const MAX_SCALE = 1.5;
/** Proportions de la coque (907 × 1912 sur la photo, comme BODY dans faceplate.jsx). */
const BODY_RATIO = 1912 / 907;

/** Largeur par défaut maximale. */
const BASE_WIDTH = 372;
/** Sous cette largeur, les touches deviennent trop petites : par défaut, la coque dépasse alors de l'écran et se fait glisser. */
const BASE_MIN = 280;
/** Plus petite largeur qu'on peut demander, et plus grande. */
const SHRUNK_MIN = 220;
const GROWN_MAX = 560;
/** Marges prises à l'écran : la coque et la croix qui dépasse de son coin. */
const EDGE = 32;
/** Un bouton de réglage (44 px) et son écart avec la coque. */
const NEED = 58;
const TOP = 20;

/** Taille affichée pour l'échelle choisie ; 1 rend la taille par défaut. Agrandie, elle reste dans l'écran. */
export const fitSize = (screen, scale = 1) => {
  const room = screen.width - EDGE;
  const tall = (screen.height - EDGE) / BODY_RATIO;
  const base = Math.round(Math.max(Math.min(BASE_WIDTH, room, tall), Math.min(BASE_MIN, room)));
  const min = Math.min(base, SHRUNK_MIN);
  const max = Math.max(base, Math.floor(Math.min(GROWN_MAX, room, tall)));
  const width = Math.min(max, Math.max(min, Math.round(base * scale)));
  return {
    width,
    height: Math.round(width * BODY_RATIO),
    scale: width / base,
    canShrink: width > min && width / base > MIN_SCALE + 0.01,
    canGrow: width < max && width / base < MAX_SCALE - 0.01,
  };
};

/** Cran suivant (10 %) à partir de l'échelle réellement affichée. */
export const stepScale = (shown, direction) =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, (Math.round(shown * 10) + direction) / 10));

const fits = (at, size, screen) => ({
  left: at.x >= NEED,
  right: screen.width - at.x - size.width >= NEED,
  below: screen.height - at.y - size.height >= NEED,
  above: at.y >= NEED,
});

/** Côté des réglages ; celui d'avant est gardé tant qu'il reste de la place. `corner` : nulle part. */
export const dockSide = (at, size, screen, previous) => {
  const free = fits(at, size, screen);
  if (free[previous]) return previous;
  return Object.keys(free).find((side) => free[side]) ?? 'corner';
};

/** Décale la coque juste assez pour qu'un côté reçoive les réglages, quand l'écran le permet. */
export const roomForDock = (at, size, screen) => {
  if (Object.values(fits(at, size, screen)).some(Boolean)) return at;
  const nearest = (value, a, b) => (Math.abs(value - a) <= Math.abs(value - b) ? a : b);
  if (screen.width - size.width >= NEED + TOP) return { x: nearest(at.x, NEED, screen.width - size.width - NEED), y: at.y };
  if (screen.height - size.height >= NEED + TOP) return { x: at.x, y: nearest(at.y, NEED, screen.height - size.height - NEED) };
  return at;
};
