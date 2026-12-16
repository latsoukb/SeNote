/**
 * Fusion d'un espace de travail venu de l'extérieur (Drive, serveur) avec l'état
 * vivant de l'application, sans jamais perdre ce que l'élève a fait entre-temps.
 *
 * Contexte : la synchronisation du démarrage calcule son résultat à partir de
 * l'état lu au lancement. Si l'élève crée un cahier (téléchargement depuis la
 * Bibliothèque) pendant ce calcul, appliquer le résultat tel quel écrase le
 * cahier neuf, puis la sauvegarde écrit l'état écrasé : le cahier est perdu.
 */

/** Garde une seule entrée par identifiant ; `prefer(a, b)` renvoie vrai si `b` doit remplacer `a`. */
export const dedupeById = (list, prefer = () => false) => {
  const out = [];
  const index = new Map();
  (list || []).forEach((item) => {
    const id = item?.id;
    if (id === undefined || id === null) {
      out.push(item);
      return;
    }
    if (!index.has(id)) {
      index.set(id, out.length);
      out.push(item);
    } else if (prefer(out[index.get(id)], item)) {
      out[index.get(id)] = item;
    }
  });
  return out;
};

const newer = (a, b) => (b?.updatedAt || 0) > (a?.updatedAt || 0);

/** Même cahier en double : on garde le plus récent ; pages et intercalaires en double (même id) : le premier. */
export const dedupeNotebooks = (notebooks) =>
  dedupeById(notebooks, newer).map((nb) => {
    if (!nb?.sections) return nb;
    const seenPages = new Set();
    const sections = dedupeById(nb.sections).map((s) => {
      const pages = (s.pages || []).filter((p) => {
        if (!p?.id) return true;
        if (seenPages.has(p.id)) return false;
        seenPages.add(p.id);
        return true;
      });
      return pages.length === (s.pages || []).length ? s : { ...s, pages };
    });
    return { ...nb, sections };
  });

/**
 * `live` : l'état courant ; `incoming` : l'état distant.
 * - tout ce qui est dans `live` reste ;
 * - ce qui n'existe que dans `incoming` est ajouté, sauf si l'élève l'a mis à la Corbeille ;
 * - un cahier présent des deux côtés prend la version la plus récente (`updatedAt`), `live` en cas d'égalité.
 */
export const mergeWorkspaces = (live, incoming) => {
  const liveTrash = live?.trash || { notebooks: [], pages: [] };
  const inTrash = new Set((liveTrash.notebooks || []).map((n) => n?.id));

  const folders = dedupeById([...(live?.folders || []), ...(incoming?.folders || [])]);

  const liveById = new Map((live?.notebooks || []).map((n) => [n.id, n]));
  const merged = (live?.notebooks || []).map((n) => {
    const remote = (incoming?.notebooks || []).find((r) => r.id === n.id);
    return remote && newer(n, remote) ? remote : n;
  });
  (incoming?.notebooks || []).forEach((r) => {
    if (!liveById.has(r.id) && !inTrash.has(r.id)) merged.push(r);
  });

  const trash = {
    ...liveTrash,
    notebooks: dedupeById([...(liveTrash.notebooks || []), ...(incoming?.trash?.notebooks || []).filter((e) => !liveById.has(e?.id))]),
    pages: dedupeById([...(liveTrash.pages || []), ...(incoming?.trash?.pages || [])]),
  };

  return {
    folders,
    notebooks: dedupeNotebooks(merged),
    trash,
    savedAt: Math.max(live?.savedAt || 0, incoming?.savedAt || 0),
  };
};
