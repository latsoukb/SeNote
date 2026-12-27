/**
 * Arborescence des dossiers : un dossier peut contenir des dossiers et des cahiers.
 *
 * Modèle : chaque dossier porte `parentId` (null = à la racine) ; chaque cahier porte
 * `folderId` (null = à la racine). Toutes les fonctions sont pures : elles renvoient de nouveaux
 * tableaux et ne touchent ni au stockage ni à l'interface.
 */

const ref = (v) => (typeof v === 'string' && v ? v : null);

/** Texte pour la recherche : sans accents, sans casse. */
export const foldText = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/** Dossiers directement dans `parentId` (null = racine). */
export const childFolders = (folders, parentId = null) =>
  folders.filter((f) => ref(f.parentId) === ref(parentId));

/** Chaîne des dossiers de la racine jusqu'à `id` (incluse). Vide si `id` est inconnu. */
export const folderChain = (folders, id) => {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain = [];
  const seen = new Set();
  let cur = byId.get(id);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = ref(cur.parentId) ? byId.get(cur.parentId) : undefined;
  }
  return chain;
};

/** Identifiants de tous les dossiers situés sous `id` (sans `id`). */
export const descendantIds = (folders, id) => {
  const out = new Set();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    for (const child of childFolders(folders, cur)) {
      if (!out.has(child.id) && child.id !== id) {
        out.add(child.id);
        stack.push(child.id);
      }
    }
  }
  return out;
};

/** Noms de la racine jusqu'au dossier `id` : ce qui sert de chemin dans un fichier .senote. */
export const pathNames = (folders, id) => folderChain(folders, id).map((f) => f.name);

/** Vrai si `folderId` peut être rangé dans `targetId` (null = racine) sans créer de boucle. */
export const canMoveFolder = (folders, folderId, targetId) => {
  const target = ref(targetId);
  if (!folders.some((f) => f.id === folderId)) return false;
  if (target === null) return true;
  if (target === folderId) return false;
  if (!folders.some((f) => f.id === target)) return false;
  return !descendantIds(folders, folderId).has(target);
};

/** Nouveaux dossiers après déplacement, ou null si le déplacement est interdit. */
export const moveFolderTo = (folders, folderId, targetId) => {
  if (!canMoveFolder(folders, folderId, targetId)) return null;
  const target = ref(targetId);
  return folders.map((f) => (f.id === folderId ? { ...f, parentId: target } : f));
};

/**
 * Plan de suppression d'un dossier. Rien n'est perdu : ses sous-dossiers et ses cahiers
 * remontent d'un niveau (dans le dossier parent, ou à la racine). Renvoie null si le dossier n'existe pas.
 * `undo` contient ce qu'il faut pour restaurer l'état exact (voir restoreFolderPlan).
 */
export const deleteFolderPlan = (folders, notebooks, id) => {
  const folder = folders.find((f) => f.id === id);
  if (!folder) return null;
  const wanted = ref(folder.parentId);
  // Parent absent, ou situé dans le dossier supprimé (boucle) : le contenu va à la racine.
  const parentId =
    wanted && wanted !== id && folders.some((f) => f.id === wanted) && !descendantIds(folders, id).has(wanted) ? wanted : null;
  const childFolderIds = childFolders(folders, id).map((f) => f.id);
  const notebookIds = notebooks.filter((n) => ref(n.folderId) === id).map((n) => n.id);
  const childSet = new Set(childFolderIds);
  const nbSet = new Set(notebookIds);
  return {
    folders: folders
      .filter((f) => f.id !== id)
      .map((f) => (childSet.has(f.id) ? { ...f, parentId } : f)),
    notebooks: notebooks.map((n) => (nbSet.has(n.id) ? { ...n, folderId: parentId } : n)),
    undo: { folder, parentId, childFolderIds, notebookIds },
  };
};

/** Annulation d'une suppression : remet le dossier et ses éléments là où ils étaient. */
export const restoreFolderPlan = (folders, notebooks, undo) => {
  const { folder, parentId, childFolderIds, notebookIds } = undo;
  if (folders.some((f) => f.id === folder.id)) return { folders, notebooks };
  const kids = new Set(childFolderIds);
  const nbs = new Set(notebookIds);
  return {
    folders: [...folders, folder].map((f) =>
      kids.has(f.id) && ref(f.parentId) === ref(parentId) ? { ...f, parentId: folder.id } : f
    ),
    notebooks: notebooks.map((n) =>
      nbs.has(n.id) && ref(n.folderId) === ref(parentId) ? { ...n, folderId: folder.id } : n
    ),
  };
};

/**
 * Vue sûre d'une arborescence, pour l'AFFICHAGE seulement : parent absent ou invalide → racine,
 * boucle → le dossier qui la ferme passe à la racine, cahier dans un dossier absent → racine.
 * Ne jamais enregistrer le résultat : pendant une synchronisation, un parent peut arriver après son
 * contenu, et le rangement serait perdu sur tous les appareils.
 */
export const repairTree = (folders, notebooks) => {
  const ids = new Set(folders.map((f) => f.id));
  const parentOf = new Map(
    folders.map((f) => {
      const p = ref(f.parentId);
      return [f.id, p && p !== f.id && ids.has(p) ? p : null];
    })
  );
  // Boucle : en remontant depuis un dossier, on revient sur lui-même.
  for (const f of folders) {
    let cur = parentOf.get(f.id);
    let steps = 0;
    while (cur && steps <= folders.length) {
      if (cur === f.id) {
        parentOf.set(f.id, null);
        break;
      }
      cur = parentOf.get(cur);
      steps += 1;
    }
  }
  const fs = folders.map((f) => {
    const p = parentOf.get(f.id);
    return f.parentId === p ? f : { ...f, parentId: p };
  });
  const nbs = notebooks.map((n) => {
    const fid = ref(n.folderId);
    const want = fid && ids.has(fid) ? fid : null;
    return n.folderId === want ? n : { ...n, folderId: want };
  });
  const changed =
    fs.some((f, i) => f !== folders[i]) || nbs.some((n, i) => n !== notebooks[i]);
  return { folders: changed ? fs : folders, notebooks: changed ? nbs : notebooks, changed };
};

/**
 * Liste aplatie dans l'ordre de l'arborescence, avec la profondeur de chaque dossier.
 * `exclude` : identifiants à retirer avec tout leur contenu (ex. le dossier qu'on déplace).
 */
export const flattenTree = (folders, { compare = () => 0, exclude = new Set() } = {}) => {
  const out = [];
  const walk = (parentId, depth) => {
    for (const f of childFolders(folders, parentId).sort(compare)) {
      if (exclude.has(f.id)) continue;
      out.push({ folder: f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
};

/**
 * Recherche sur toute l'arborescence : dossiers dont le nom correspond, cahiers dont le titre correspond.
 * `where` : chemin lisible du lieu (« Année › Cours ») pour afficher où se trouve chaque résultat.
 */
export const searchTree = (folders, notebooks, query, { compare = () => 0, inside = null } = {}) => {
  const q = foldText(query);
  if (!q) return { folders: [], notebooks: [] };
  const where = (folderId) => folderChain(folders, folderId).map((f) => f.name).join(' › ');
  return {
    folders: folders
      .filter((f) => foldText(f.name).includes(q))
      .sort(compare)
      .map((f) => ({ ...f, where: where(ref(f.parentId)) })),
    notebooks: notebooks
      .filter((n) => foldText(n.title).includes(q) || inside?.has(n.id))
      .sort(compare)
      .map((n) => ({ ...n, where: where(ref(n.folderId)) })),
  };
};

/**
 * Trouve, ou crée à partir de `names`, la chaîne de dossiers (un par niveau), en partant de la racine.
 * `make(name, parentId)` fabrique un nouveau dossier. Renvoie { folders, leafId }.
 */
export const ensureFolderPath = (folders, names, make) => {
  let list = folders;
  let parentId = null;
  for (const raw of names) {
    const name = String(raw || '').trim().slice(0, 200);
    if (!name) continue;
    const existing = childFolders(list, parentId).find((f) => foldText(f.name) === foldText(name));
    if (existing) {
      parentId = existing.id;
    } else {
      const created = make(name, parentId);
      list = [...list, created];
      parentId = created.id;
    }
  }
  return { folders: list, leafId: parentId };
};
