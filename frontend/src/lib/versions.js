/**
 * Versions précédentes d'un cahier, sur cet appareil (IndexedDB, par compte) : prises à l'ouverture,
 * toutes les dix minutes d'écriture et à la fermeture. Restaurer garde d'abord l'état présent.
 */
import { scopedKey } from './accountScope';
import { runLocal } from './localDb';
import { collectPageImageRefs, collectPdfSourceIds } from './pageImages';

const db = () => ({ name: scopedKey('senote-versions'), version: 1, stores: ['meta', 'data'] });
export const VERSION_EVERY_MS = 10 * 60_000;
/** Les dernières au complet, puis une par jour. */
const KEEP_RECENT = 12;
const KEEP_DAILY = 14;

const value = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const pagesOf = (nb) => (nb?.sections || []).flatMap((s) => s.pages || []);

/** Empreinte du contenu : deux versions identiques n'en font qu'une. */
export const contentSignature = (nb) => {
  let h = 0x811c9dc5;
  const s = JSON.stringify(nb?.sections || []);
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `${h.toString(36)}-${s.length.toString(36)}`;
};

/** Versions à effacer, `metas` de la plus récente à la plus ancienne. */
export const versionsToDrop = (metas) => {
  const days = new Set();
  return metas.slice(KEEP_RECENT).filter((m) => {
    const day = new Date(m.at).toDateString();
    if (days.has(day) || days.size >= KEEP_DAILY) return true;
    days.add(day);
    return false;
  });
};

const allMetas = async () => (await runLocal(db(), 'meta', 'readonly', (s) => value(s.getAll()))) || [];

export const listVersions = async (notebookId) => (await allMetas()).filter((m) => m.notebookId === notebookId).sort((a, b) => b.at - a.at);

export const readVersion = (id) => runLocal(db(), 'data', 'readonly', (s) => value(s.get(id)));

const drop = async (ids) => {
  if (!ids.length) return;
  await runLocal(db(), 'meta', 'readwrite', (s) => ids.forEach((id) => s.delete(id)));
  await runLocal(db(), 'data', 'readwrite', (s) => ids.forEach((id) => s.delete(id)));
};

/** Garde l'état du cahier s'il a changé depuis la dernière version. Renvoie true si une version est écrite. */
export const keepVersion = async (nb, now = Date.now()) => {
  const pages = pagesOf(nb);
  if (!pages.some((p) => p.strokes?.length || p.textBoxes?.length || p.images?.length || p.pdfBackground)) return false;
  const sig = contentSignature(nb);
  const metas = await listVersions(nb.id);
  if (metas[0]?.sig === sig) return false;
  const id = `${nb.id}:${now}`;
  const content = { notebooks: [{ sections: nb.sections }] };
  const meta = { id, notebookId: nb.id, at: now, sig, pages: pages.length, images: [...collectPageImageRefs(content)], sources: [...collectPdfSourceIds(content)] };
  await runLocal(db(), 'data', 'readwrite', (s) => void s.put({ sections: nb.sections }, id));
  await runLocal(db(), 'meta', 'readwrite', (s) => void s.put(meta, id));
  await drop(versionsToDrop([meta, ...metas]).map((m) => m.id));
  return true;
};

/** Images et PDF d'origine cités par une version : à garder tant qu'elle existe. */
export const versionImageRefs = async () => {
  const metas = await allMetas();
  return { images: metas.flatMap((m) => m.images || []), sources: metas.flatMap((m) => m.sources || []) };
};

/** Efface les versions de cahiers qui n'existent plus, même dans la Corbeille. */
export const cleanupVersions = async (notebookIds) => drop((await allMetas()).filter((m) => !notebookIds.has(m.notebookId)).map((m) => m.id));
