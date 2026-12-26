/**
 * Mise à la corbeille et restauration, en fonctions pures sur { notebooks, trash }.
 * Chaque fonction calcule ce qui change à partir de l'état reçu : jamais à partir d'une variable
 * remplie pendant une mise à jour React (elle peut être exécutée plus tard, et le cahier serait
 * alors retiré de la liste sans entrer dans la corbeille).
 */
export const addTrashed = (list, entry) => [entry, ...(list || []).filter((x) => x.id !== entry.id)];

/** { entry, original, workspace } ou null si le cahier n'est pas là. */
export const trashNotebook = (ws, id, now = Date.now()) => {
  const nb = ws.notebooks.find((n) => n.id === id);
  if (!nb) return null;
  // Un cahier partagé mis à la corbeille devient une copie ordinaire.
  const { collab, ...plain } = nb; // eslint-disable-line no-unused-vars
  const entry = { ...plain, deletedAt: now };
  return {
    entry,
    original: nb,
    workspace: {
      ...ws,
      notebooks: ws.notebooks.filter((n) => n.id !== id),
      trash: { ...ws.trash, notebooks: addTrashed(ws.trash.notebooks, entry) },
    },
  };
};

/** { notebook, workspace } ou null. */
export const restoreNotebook = (ws, id, normalize = (n) => n) => {
  const found = (ws.trash.notebooks || []).find((n) => n.id === id);
  if (!found) return null;
  const { deletedAt, ...rest } = found; // eslint-disable-line no-unused-vars
  const notebook = normalize(rest);
  return {
    notebook,
    workspace: {
      ...ws,
      notebooks: [notebook, ...ws.notebooks.filter((n) => n.id !== id)],
      trash: { ...ws.trash, notebooks: ws.trash.notebooks.filter((n) => n.id !== id) },
    },
  };
};
