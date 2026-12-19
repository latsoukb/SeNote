/**
 * Applique à un espace de travail { folders, notebooks, trash } les changements décidés par le
 * moteur de synchronisation. Fonction pure : utilisée pour l'application et pour les tests.
 *
 * changes = { upsert: [cahier], trash: [entrée de corbeille], remove: [id], copies: [cahier],
 *             upsertFolders: [dossier], removeFolders: [id] }
 */
export const applyChanges = (w, c) => {
  const upsert = c.upsert || [];
  const trashed = c.trash || [];
  const remove = new Set(c.remove || []);
  const upsertIds = new Set(upsert.map((n) => n.id));
  const trashIds = new Set(trashed.map((n) => n.id));

  const swap = (list, incoming) => {
    const byId = new Map(incoming.map((n) => [n.id, n]));
    const out = list.map((n) => (byId.has(n.id) ? byId.get(n.id) : n));
    const present = new Set(list.map((n) => n.id));
    return [...incoming.filter((n) => !present.has(n.id)), ...out];
  };

  let notebooks = (w.notebooks || []).filter((n) => !remove.has(n.id) && !trashIds.has(n.id));
  notebooks = swap(notebooks, upsert);
  notebooks = [...(c.copies || []), ...notebooks];

  let trashNotebooks = (w.trash?.notebooks || []).filter((n) => !remove.has(n.id) && !upsertIds.has(n.id));
  trashNotebooks = swap(trashNotebooks, trashed);

  let folders = (w.folders || []).filter((f) => !(c.removeFolders || []).includes(f.id));
  folders = swap(folders, c.upsertFolders || []);

  return { ...w, folders, notebooks, trash: { ...(w.trash || { pages: [] }), notebooks: trashNotebooks } };
};
