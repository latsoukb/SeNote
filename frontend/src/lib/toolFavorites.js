import { HIGHLIGHTER_COLORS, PEN_COLORS } from '../mock/mock';

/**
 * Favoris de couleur et d'épaisseur de chaque outil (spec section 4).
 * Chaque outil garde 3 favoris et l'indice de celui qui est sélectionné.
 *
 * Mêmes clés localStorage qu'avant la refonte. L'ancien format
 * ({ pen: '#0F172A' } ou { pen: 2.5 }) est toujours lu : la valeur
 * de l'élève devient le premier favori, sélectionné.
 */

const COLORS_KEY = 'senote-tool-colors';
const THICKNESS_KEY = 'senote-tool-thickness';
const VERSION = 2;

export const FAVORITE_COUNT = 3;

/** Outils qui ont des couleurs favorites, et ceux qui ont des épaisseurs favorites. */
export const COLOR_TOOLS = ['pen', 'highlighter', 'text'];
export const THICKNESS_TOOLS = ['pen', 'highlighter', 'eraser'];

export const DEFAULT_COLOR_FAVORITES = {
  pen: ['#0F172A', '#2563EB', '#DC2626'],
  highlighter: ['#FFF700', '#00FF41', '#FF2D95'],
  text: ['#0F172A', '#2563EB', '#DC2626'],
};

export const DEFAULT_THICKNESS_FAVORITES = {
  pen: [1.5, 2.5, 4],
  highlighter: [10, 18, 26],
  eraser: [8, 16, 30],
};

/** Bornes des curseurs : les mêmes qu'avant la refonte. */
export const THICKNESS_RANGE = {
  pen: { min: 1, max: 12, step: 0.5 },
  highlighter: { min: 1, max: 30, step: 0.5 },
  eraser: { min: 4, max: 40, step: 1 },
};

/** Palette complète proposée au second tap sur une couleur. */
export const paletteForTool = (tool) => (tool === 'highlighter' ? HIGHLIGHTER_COLORS : PEN_COLORS);

const readJson = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify({ version: VERSION, ...value }));
  } catch {
    /* préférences non mémorisées (stockage plein ou bloqué) */
  }
};

/** Place `value` en premier favori ; complète avec les défauts sans doublon. */
const favoritesFrom = (value, defaults, same = (a, b) => a === b) => {
  const rest = defaults.filter((d) => !same(d, value));
  return [value, ...rest].slice(0, FAVORITE_COUNT);
};

const isValidEntry = (entry, check) =>
  entry &&
  Array.isArray(entry.favorites) &&
  entry.favorites.length === FAVORITE_COUNT &&
  entry.favorites.every(check) &&
  Number.isInteger(entry.selected) &&
  entry.selected >= 0 &&
  entry.selected < FAVORITE_COUNT;

const loadFavorites = (key, tools, defaults, check, same) => {
  const stored = readJson(key) || {};
  const result = {};
  tools.forEach((tool) => {
    const entry = stored[tool];
    if (stored.version === VERSION && isValidEntry(entry, check)) {
      result[tool] = { favorites: [...entry.favorites], selected: entry.selected };
    } else if (check(entry)) {
      // Ancien format : une seule valeur par outil.
      result[tool] = { favorites: favoritesFrom(entry, defaults[tool], same), selected: 0 };
    } else {
      result[tool] = { favorites: [...defaults[tool]], selected: 0 };
    }
  });
  return result;
};

const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v);
const isThickness = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const sameColor = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

export const loadColorFavorites = () =>
  loadFavorites(COLORS_KEY, COLOR_TOOLS, DEFAULT_COLOR_FAVORITES, isColor, sameColor);

export const loadThicknessFavorites = () =>
  loadFavorites(THICKNESS_KEY, THICKNESS_TOOLS, DEFAULT_THICKNESS_FAVORITES, isThickness);

export const saveColorFavorites = (state) => writeJson(COLORS_KEY, state);
export const saveThicknessFavorites = (state) => writeJson(THICKNESS_KEY, state);

/** Outil dont on lit la couleur : la gomme et les instruments reprennent le stylo. */
const colorToolFor = (tool) => (COLOR_TOOLS.includes(tool) ? tool : 'pen');
/** Outil dont on lit l'épaisseur : le texte reprend le stylo (taille du texte). */
const thicknessToolFor = (tool) => (THICKNESS_TOOLS.includes(tool) ? tool : 'pen');

const selectedValue = (entry) => entry.favorites[entry.selected];

export const colorForTool = (state, tool) => selectedValue(state[colorToolFor(tool)]);
export const thicknessForTool = (state, tool) => selectedValue(state[thicknessToolFor(tool)]);

/** Sélectionne le favori `index` de l'outil. */
export const withSelected = (state, tool, index) => ({
  ...state,
  [tool]: { ...state[tool], selected: index },
});

/** Remplace la valeur du favori `index` (et le sélectionne). */
export const withFavoriteValue = (state, tool, index, value) => {
  const favorites = [...state[tool].favorites];
  favorites[index] = value;
  return { ...state, [tool]: { favorites, selected: index } };
};
