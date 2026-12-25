/** Ordre des polices de texte : la dernière utilisée en haut, les autres dans l'ordre d'origine. */

export const RECENT_FONTS_KEY = 'senote-text-font-recent';
const MAX_RECENT = 20;

export const readRecentFontIds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_FONTS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

/** Enregistre une utilisation : l'id passe en tête de liste. */
export const recordFontUse = (id) => {
  const next = [id, ...readRecentFontIds().filter((x) => x !== id)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_FONTS_KEY, JSON.stringify(next));
  } catch {
    /* stockage plein ou désactivé : l'ordre reste celui de la session */
  }
  return next;
};

/** Trie sans muter : polices utilisées (plus récente d'abord), puis le reste dans l'ordre d'origine. */
export const sortFontsByRecent = (fonts, recentIds) => {
  const rank = new Map(recentIds.map((id, i) => [id, i]));
  const rankOf = (f) => (rank.has(f.id) ? rank.get(f.id) : Infinity);
  return fonts
    .map((f, i) => ({ f, i }))
    .sort((a, b) => {
      const ra = rankOf(a.f);
      const rb = rankOf(b.f);
      if (ra !== rb) return ra < rb ? -1 : 1;
      return a.i - b.i;
    })
    .map(({ f }) => f);
};
