import {
  canMoveFolder,
  childFolders,
  deleteFolderPlan,
  descendantIds,
  ensureFolderPath,
  flattenTree,
  folderChain,
  moveFolderTo,
  pathNames,
  repairTree,
  restoreFolderPlan,
  searchTree,
} from './folderTree';

// Année > Cours > (Maths, Physique) ; Année > Projets ; Archives à la racine.
const F = (id, name, parentId = null) => ({ id, name, color: '#000', icon: 'folder', parentId });
const folders = [
  F('annee', 'Année'),
  F('cours', 'Cours', 'annee'),
  F('maths', 'Mathématiques', 'cours'),
  F('phys', 'Physique', 'cours'),
  F('projets', 'Projets', 'annee'),
  F('archives', 'Archives'),
];
const N = (id, title, folderId = null) => ({ id, title, folderId });
const notebooks = [N('n1', 'Algèbre', 'maths'), N('n2', 'Ondes', 'phys'), N('n3', 'Cahier de l’année', 'annee'), N('n4', 'Vieux cahier')];

describe('arborescence : lecture', () => {
  test('childFolders renvoie les enfants directs (racine = null)', () => {
    expect(childFolders(folders, null).map((f) => f.id)).toEqual(['annee', 'archives']);
    expect(childFolders(folders, 'annee').map((f) => f.id)).toEqual(['cours', 'projets']);
    expect(childFolders(folders, 'maths')).toEqual([]);
  });

  test('un parentId absent (anciennes données) compte comme racine', () => {
    const legacy = [{ id: 'x', name: 'Ancien' }];
    expect(childFolders(legacy, null).map((f) => f.id)).toEqual(['x']);
  });

  test('folderChain va de la racine au dossier (3 niveaux)', () => {
    expect(folderChain(folders, 'maths').map((f) => f.id)).toEqual(['annee', 'cours', 'maths']);
    expect(folderChain(folders, 'inconnu')).toEqual([]);
  });

  test('pathNames donne le chemin lisible', () => {
    expect(pathNames(folders, 'maths')).toEqual(['Année', 'Cours', 'Mathématiques']);
    expect(pathNames(folders, null)).toEqual([]);
  });

  test('descendantIds couvre toute la sous-arborescence', () => {
    expect([...descendantIds(folders, 'annee')].sort()).toEqual(['cours', 'maths', 'phys', 'projets']);
    expect([...descendantIds(folders, 'maths')]).toEqual([]);
  });
});

describe('déplacer un dossier', () => {
  test('dans un autre dossier', () => {
    const out = moveFolderTo(folders, 'archives', 'projets');
    expect(out.find((f) => f.id === 'archives').parentId).toBe('projets');
    expect(pathNames(out, 'archives')).toEqual(['Année', 'Projets', 'Archives']);
  });

  test('plein dossier : ses sous-dossiers et cahiers suivent (le contenu ne change pas)', () => {
    const out = moveFolderTo(folders, 'cours', 'archives');
    expect(pathNames(out, 'maths')).toEqual(['Archives', 'Cours', 'Mathématiques']);
    expect(pathNames(out, 'phys')).toEqual(['Archives', 'Cours', 'Physique']);
  });

  test('vers la racine (sortir du dossier)', () => {
    const out = moveFolderTo(folders, 'cours', null);
    expect(out.find((f) => f.id === 'cours').parentId).toBeNull();
    expect(childFolders(out, null).map((f) => f.id).sort()).toEqual(['annee', 'archives', 'cours']);
  });

  test('refusé : dans soi-même ou dans un descendant (boucle)', () => {
    expect(canMoveFolder(folders, 'annee', 'annee')).toBe(false);
    expect(canMoveFolder(folders, 'annee', 'maths')).toBe(false);
    expect(moveFolderTo(folders, 'annee', 'cours')).toBeNull();
  });

  test('refusé : cible inexistante ou dossier inconnu', () => {
    expect(canMoveFolder(folders, 'archives', 'fantome')).toBe(false);
    expect(canMoveFolder(folders, 'fantome', null)).toBe(false);
  });

  test('ne modifie pas le tableau d’origine', () => {
    const before = JSON.stringify(folders);
    moveFolderTo(folders, 'archives', 'projets');
    expect(JSON.stringify(folders)).toBe(before);
  });
});

describe('supprimer un dossier (rien n’est perdu)', () => {
  test('les sous-dossiers remontent dans le dossier parent', () => {
    const plan = deleteFolderPlan(folders, notebooks, 'cours');
    expect(plan.folders.some((f) => f.id === 'cours')).toBe(false);
    expect(pathNames(plan.folders, 'maths')).toEqual(['Année', 'Mathématiques']);
    expect(pathNames(plan.folders, 'phys')).toEqual(['Année', 'Physique']);
    // Les cahiers rangés dans un sous-dossier ne bougent pas.
    expect(plan.notebooks.find((n) => n.id === 'n1').folderId).toBe('maths');
  });

  test('les cahiers rangés directement dans le dossier supprimé remontent aussi', () => {
    const withDirect = [...notebooks, N('n5', 'Brouillon', 'cours')];
    const plan = deleteFolderPlan(folders, withDirect, 'cours');
    expect(plan.notebooks.find((n) => n.id === 'n5').folderId).toBe('annee');
    expect(plan.undo.notebookIds).toEqual(['n5']);
  });

  test('supprimer un dossier racine envoie son contenu à la racine', () => {
    const plan = deleteFolderPlan(folders, notebooks, 'annee');
    expect(plan.notebooks.find((n) => n.id === 'n3').folderId).toBeNull();
    expect(childFolders(plan.folders, null).map((f) => f.id).sort()).toEqual(['archives', 'cours', 'projets']);
  });

  test('aucun cahier ni dossier perdu', () => {
    const plan = deleteFolderPlan(folders, notebooks, 'annee');
    expect(plan.folders).toHaveLength(folders.length - 1);
    expect(plan.notebooks).toHaveLength(notebooks.length);
  });

  test('annulation : restitue exactement l’arborescence et les cahiers d’origine', () => {
    const plan = deleteFolderPlan(folders, notebooks, 'cours');
    const back = restoreFolderPlan(plan.folders, plan.notebooks, plan.undo);
    expect(pathNames(back.folders, 'maths')).toEqual(['Année', 'Cours', 'Mathématiques']);
    expect(pathNames(back.folders, 'phys')).toEqual(['Année', 'Cours', 'Physique']);
    expect(back.notebooks.find((n) => n.id === 'n1').folderId).toBe('maths');
    expect(back.folders.find((f) => f.id === 'cours')).toEqual(folders.find((f) => f.id === 'cours'));
  });

  test('annulation ne touche pas aux éléments déplacés entre-temps', () => {
    const plan = deleteFolderPlan(folders, notebooks, 'cours');
    const moved = plan.notebooks.map((n) => (n.id === 'n2' ? { ...n, folderId: 'projets' } : n));
    const back = restoreFolderPlan(plan.folders, moved, plan.undo);
    expect(back.notebooks.find((n) => n.id === 'n2').folderId).toBe('projets');
    expect(back.notebooks.find((n) => n.id === 'n1').folderId).toBe('maths');
  });

  test('annulation idempotente si le dossier est déjà revenu', () => {
    const plan = deleteFolderPlan(folders, notebooks, 'cours');
    const once = restoreFolderPlan(plan.folders, plan.notebooks, plan.undo);
    const twice = restoreFolderPlan(once.folders, once.notebooks, plan.undo);
    expect(twice.folders).toBe(once.folders);
  });

  test('dossier inconnu : rien à faire', () => {
    expect(deleteFolderPlan(folders, notebooks, 'fantome')).toBeNull();
  });
});

describe('réparation après stockage ou synchronisation', () => {
  test('un état sain ne change pas (mêmes références)', () => {
    const r = repairTree(folders, notebooks);
    expect(r.changed).toBe(false);
    expect(r.folders).toBe(folders);
    expect(r.notebooks).toBe(notebooks);
  });

  test('parent absent → racine', () => {
    const r = repairTree([F('a', 'A', 'disparu')], []);
    expect(r.folders[0].parentId).toBeNull();
    expect(r.changed).toBe(true);
  });

  test('boucle entre deux appareils (A dans B, B dans A) : on casse la boucle sans rien perdre', () => {
    const loop = [F('a', 'A', 'b'), F('b', 'B', 'a')];
    const r = repairTree(loop, []);
    expect(r.folders).toHaveLength(2);
    const roots = childFolders(r.folders, null);
    expect(roots.length).toBeGreaterThanOrEqual(1);
    expect(folderChain(r.folders, 'a').length).toBeLessThanOrEqual(2);
    expect(folderChain(r.folders, 'b').length).toBeLessThanOrEqual(2);
  });

  test('dossier qui pointe sur lui-même → racine', () => {
    const r = repairTree([F('a', 'A', 'a')], []);
    expect(r.folders[0].parentId).toBeNull();
  });

  test('cahier dans un dossier disparu → racine', () => {
    const r = repairTree(folders, [N('x', 'Perdu', 'fantome')]);
    expect(r.notebooks[0].folderId).toBeNull();
  });
});

describe('liste aplatie et recherche', () => {
  test('flattenTree donne la profondeur de chaque dossier dans l’ordre', () => {
    const flat = flattenTree(folders, { compare: (a, b) => a.name.localeCompare(b.name, 'fr') });
    expect(flat.map((x) => [x.folder.id, x.depth])).toEqual([
      ['annee', 0],
      ['cours', 1],
      ['maths', 2],
      ['phys', 2],
      ['projets', 1],
      ['archives', 0],
    ]);
  });

  test('flattenTree exclut un dossier et tout son contenu', () => {
    const flat = flattenTree(folders, { exclude: new Set(['cours']) });
    expect(flat.map((x) => x.folder.id)).toEqual(['annee', 'projets', 'archives']);
  });

  test('recherche profonde : trouve un cahier au 3e niveau avec son lieu', () => {
    const r = searchTree(folders, notebooks, 'algebre');
    expect(r.notebooks.map((n) => n.id)).toEqual(['n1']);
    expect(r.notebooks[0].where).toBe('Année › Cours › Mathématiques');
  });

  test('recherche profonde : trouve un dossier imbriqué', () => {
    const r = searchTree(folders, notebooks, 'phys');
    expect(r.folders.map((f) => f.id)).toEqual(['phys']);
    expect(r.folders[0].where).toBe('Année › Cours');
  });

  test('insensible aux accents et à la casse', () => {
    expect(searchTree(folders, notebooks, 'MATHEMATIQUES').folders.map((f) => f.id)).toEqual(['maths']);
  });

  test('requête vide : aucun résultat', () => {
    expect(searchTree(folders, notebooks, '   ')).toEqual({ folders: [], notebooks: [] });
  });

  test('cahier à la racine : lieu vide', () => {
    expect(searchTree(folders, notebooks, 'vieux').notebooks[0].where).toBe('');
  });
});

describe('ensureFolderPath (import d’un .senote avec son chemin)', () => {
  const make = (name, parentId) => F(`new-${name}-${parentId}`, name, parentId);

  test('recrée le chemin manquant, niveau par niveau', () => {
    const r = ensureFolderPath([], ['Année', 'Cours'], make);
    expect(pathNames(r.folders, r.leafId)).toEqual(['Année', 'Cours']);
  });

  test('réutilise un dossier existant de même nom (sans accents ni casse)', () => {
    const r = ensureFolderPath(folders, ['annee', 'COURS', 'Histoire'], make);
    expect(r.folders).toHaveLength(folders.length + 1);
    expect(pathNames(r.folders, r.leafId)).toEqual(['Année', 'Cours', 'Histoire']);
  });

  test('un chemin vide donne la racine', () => {
    expect(ensureFolderPath(folders, [], make)).toEqual({ folders, leafId: null });
  });
});

describe('la réparation ne sert qu’à l’affichage', () => {
  test('contenu reçu avant son dossier : à la racine en attendant, puis à sa place, sans réécriture', () => {
    const early = [F('maths', 'Maths', 'cours')];
    const nbs = [N('n1', 'Algèbre', 'maths'), N('n2', 'Ondes', 'phys')];
    expect(flattenTree(repairTree(early, nbs).folders)).toHaveLength(1);
    expect(early[0].parentId).toBe('cours');
    expect(nbs[1].folderId).toBe('phys');
    const full = [...early, F('cours', 'Cours'), F('phys', 'Physique', 'cours')];
    expect(pathNames(repairTree(full, nbs).folders, 'maths')).toEqual(['Cours', 'Maths']);
    expect(repairTree(full, nbs).notebooks[1].folderId).toBe('phys');
  });

  test('supprimer un dossier pris dans une boucle ne laisse rien d’invisible', () => {
    const plan = deleteFolderPlan([F('a', 'A', 'b'), F('b', 'B', 'a')], [N('n', 'Cahier', 'a')], 'a');
    expect(plan.folders).toEqual([F('b', 'B', null)]);
    expect(plan.notebooks[0].folderId).toBeNull();
  });
});
