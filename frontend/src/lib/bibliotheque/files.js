/**
 * Les PDF de la Bibliothèque gardés sur l'appareil : un document ouvert une fois se rouvre sans Internet.
 */
import { createStore } from '../idbStore';
import { isNativeApp } from '../platform';
import { documentUrl } from './catalogue';
import { sharedUrl } from './shared';

const store = createStore('senote-documents');
const INDEX = '__index';

export const storedIds = async () => new Set((await store.get(INDEX)) || []);
let chain = Promise.resolve();
const setIndex = (change) => {
  // Les écritures de l'index se suivent : deux téléchargements ne s'écrasent pas.
  chain = chain.then(async () => {
    const ids = await storedIds();
    change(ids);
    await store.set(INDEX, [...ids]);
  });
  return chain;
};

export const removeFile = async (id) => {
  await store.remove(id);
  await setIndex((ids) => ids.delete(id));
};

/** Téléchargement avec progression (0 à 1). */
export const fetchWithProgress = async (url, onProgress) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) {
    const buf = await res.arrayBuffer();
    onProgress?.(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(Math.min(1, received / total));
  }
  const out = new Uint8Array(received);
  let offset = 0;
  chunks.forEach((c) => {
    out.set(c, offset);
    offset += c.length;
  });
  return out.buffer;
};

const isPdf = (buffer) => String.fromCharCode(...new Uint8Array(buffer.slice(0, 5))) === '%PDF-';

/** La copie gardée sur l'appareil, s'il y en a une. */
export const keptBuffer = async (id) => (await store.get(id))?.slice(0) || null;

/** Le contenu du PDF : celui de l'appareil s'il y est, sinon téléchargé puis gardé. */
export const getDocumentBuffer = async (doc, onProgress) => {
  const kept = await store.get(doc.id);
  if (kept) {
    onProgress?.(1);
    return kept.slice(0);
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Pas de connexion : ce document n’est pas encore sur cet appareil.');
  }
  const buffer = await fetchWithProgress(doc.path ? await sharedUrl(doc.path) : documentUrl(doc), onProgress);
  if (!isPdf(buffer)) throw new Error('Le fichier reçu n’est pas un document. Réessaie plus tard.');
  if (await store.set(doc.id, buffer.slice(0))) await setIndex((ids) => ids.add(doc.id));
  return buffer;
};

export const fileName = (doc) => `${String(doc.titre).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)}.pdf`;

/** « Télécharger » : une copie du PDF hors de l'application (dossier Téléchargements ou Documents). */
export const saveToDevice = async (doc) => {
  const blob = new Blob([await getDocumentBuffer(doc)], { type: 'application/pdf' });
  if (isNativeApp()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const file = { path: `SeNote/${fileName(doc)}`, data, recursive: true };
    try {
      await Filesystem.writeFile({ ...file, directory: Directory.Documents });
      return 'Documents/SeNote';
    } catch {
      // Android ancien sans accès au dossier Documents : le dossier de SeNote, visible dans le gestionnaire de fichiers.
      await Filesystem.writeFile({ ...file, directory: Directory.External });
      return 'le dossier de SeNote';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(doc);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'Téléchargements';
};
