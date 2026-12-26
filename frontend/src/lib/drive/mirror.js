/**
 * Le dossier SeNote visible dans Drive, rangé comme « Tous les cahiers » : mêmes dossiers et
 * sous-dossiers, un PDF par cahier. Rien de technique. Partagé par les deux éditions.
 *
 * Prudence : on ne retire de Drive que ce que cet appareil a lui-même vu disparaître (ou qui est dans
 * sa Corbeille), et toujours vers la Corbeille de Drive. Ce qui vient d'un autre appareil reste.
 */
import { flattenTree, repairTree } from '../folderTree';
import { SyncError } from '../sync/engine';
import { FOLDER_MIME } from './client';

const PDF = 'application/pdf';
const MARK = { senoteApp: '1' };

const clean = (s) => String(s || '').replace(/[\\/?%*:|"<>]/g, '-').trim().slice(0, 80);
export const pdfName = (title) => `${clean(title) || 'Cahier'}.pdf`;

/**
 * `render(cahier)` → Blob PDF. `store` garde ce qui a été rangé la dernière fois.
 * `quietMs` : un cahier en cours d'écriture attend une pause avant d'être refait.
 */
export const createDriveMirror = ({ client, rootId, render, store, adopt = async () => ({}), now = Date.now, quietMs = 0 }) => async ({ folders = [], notebooks = [], trash = [] } = {}) => {
  const state = { sig: '', nb: [], fd: [], ...(store.load() || {}) };
  const sig = JSON.stringify([
    folders.map((f) => [f.id, f.name, f.parentId || null]),
    notebooks.map((n) => [n.id, n.title, n.folderId || null, n.updatedAt || 0]),
    trash.map((n) => n.id),
  ]);
  if (sig === state.sig) return { pending: false, changed: 0 };

  const root = await rootId();
  const all = await client.list(MARK);
  const group = (key) => {
    const map = new Map();
    all.forEach((f) => {
      const id = f.appProperties?.[key];
      if (id) map.set(id, [...(map.get(id) || []), f]);
    });
    return map;
  };
  const dirs = group('senoteAppFolder');
  const pdfs = group('senoteNb');
  const adopted = await adopt();
  const trashed = new Set();
  let changed = 0;
  let pending = false;

  const toTrash = async (file) => {
    await client.patch(file.id, { trashed: true }).catch((e) => {
      if (e.kind !== 'notfound') throw e;
    });
    trashed.add(file.id);
    changed += 1;
  };

  /** Renomme et déplace au besoin. */
  const place = async (file, name, parent) => {
    const moved = !file.parents?.includes(parent);
    if (!moved && file.name === name) return;
    await client.patch(file.id, { name }, moved ? { addParents: parent, removeParents: (file.parents || []).join(',') } : {});
    file.parents = [parent];
    file.name = name;
    changed += 1;
  };

  /* Dossiers, parents d'abord. */
  const driveDir = new Map();
  for (const { folder } of flattenTree(repairTree(folders, []).folders)) {
    const parent = driveDir.get(folder.parentId) || root;
    const name = String(folder.name || 'Dossier');
    let file = dirs.get(folder.id)?.[0];
    if (file) await place(file, name, parent);
    else {
      file = await client.createFolder({ name, parents: [parent], appProperties: { ...MARK, senoteAppFolder: folder.id } });
      changed += 1;
    }
    driveDir.set(folder.id, file.id);
  }

  /* Un PDF par cahier. */
  for (const nb of notebooks) {
    const parent = driveDir.get(nb.folderId) || root;
    const name = pdfName(nb.title);
    let file = pdfs.get(nb.id)?.[0] || all.find((f) => f.id === adopted[nb.id] && f.mimeType === PDF);
    const stamp = Number(nb.updatedAt || 0);
    const stale = !file || !(Number(file.appProperties?.h || 0) >= stamp) || !file.appProperties?.senoteNb;
    if (file) await place(file, name, parent);
    if (stale) {
      if (file && quietMs && now() - stamp < quietMs) {
        pending = true;
        continue;
      }
      try {
        const blob = await render(nb);
        const meta = { appProperties: { ...MARK, senoteNb: nb.id, h: String(stamp) }, ...(stamp ? { modifiedTime: new Date(stamp).toISOString() } : {}) };
        if (file) {
          await client.updateBlob(file.id, blob);
          await client.patch(file.id, meta);
        } else await client.createBlob({ name, mimeType: PDF, parents: [parent], ...meta }, blob);
        changed += 1;
      } catch (e) {
        if (e instanceof SyncError && e.kind !== 'notfound') throw e;
        pending = true; // un cahier illisible ne bloque pas les autres
        console.warn(`PDF « ${nb.title} » reporté`, e);
      }
    }
    for (const extra of (pdfs.get(nb.id) || []).slice(1)) await toTrash(extra);
  }

  /* Cahiers supprimés ici (ou mis à la Corbeille). */
  const live = new Set(notebooks.map((n) => n.id));
  for (const id of new Set([...state.nb, ...trash.map((n) => n.id)])) {
    if (live.has(id)) continue;
    const files = pdfs.get(id) || all.filter((f) => f.id === adopted[id]);
    for (const file of files) await toTrash(file);
  }

  /* Dossiers supprimés ici : seulement s'ils ne contiennent plus rien de nous. */
  const kept = new Set(folders.map((f) => f.id));
  const gone = state.fd.filter((id) => !kept.has(id)).reverse(); // les plus profonds d'abord
  for (const id of gone) {
    for (const dir of dirs.get(id) || []) {
      const inside = all.filter((f) => !trashed.has(f.id) && f.parents?.includes(dir.id));
      const busy = inside.some((f) => !(f.mimeType === FOLDER_MIME && gone.includes(f.appProperties?.senoteAppFolder)));
      if (!busy) await toTrash(dir);
    }
  }

  store.save({ sig: pending ? '' : sig, nb: [...live], fd: flattenTree(repairTree(folders, []).folders).map(({ folder }) => folder.id) });
  return { pending, changed };
};
