/**
 * Enregistrements d'un cahier, sur cet appareil seulement (IndexedDB, par compte).
 * Le son est écrit par morceaux pendant l'enregistrement : une fermeture brutale ne perd que les dernières secondes.
 */
import { scopedKey } from '../accountScope';
import { runLocal } from '../localDb';

const db = () => ({ name: scopedKey('senote-audio'), version: 1, stores: ['recordings', 'chunks'] });
const value = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** { id, notebookId, startedAt, duration, segments, mime, chunks, title? } */
export const saveRecording = (rec) => runLocal(db(), 'recordings', 'readwrite', (s) => void s.put(rec, rec.id));
export const listAllRecordings = async () => (await runLocal(db(), 'recordings', 'readonly', (s) => value(s.getAll()))) || [];
export const listRecordings = async (notebookId) =>
  (await listAllRecordings()).filter((r) => r.notebookId === notebookId).sort((a, b) => b.startedAt - a.startedAt);

const chunkKey = (id, n) => `${id}:${String(n).padStart(6, '0')}`;
export const saveChunk = (id, n, blob) => runLocal(db(), 'chunks', 'readwrite', (s) => void s.put(blob, chunkKey(id, n)));

export const readRecordingBlob = async (rec) => {
  const range = IDBKeyRange.bound(chunkKey(rec.id, 0), chunkKey(rec.id, 999999));
  const parts = await runLocal(db(), 'chunks', 'readonly', (s) => value(s.getAll(range)));
  return new Blob(parts || [], { type: rec.mime });
};

export const deleteRecording = async (id) => {
  await runLocal(db(), 'recordings', 'readwrite', (s) => void s.delete(id));
  await runLocal(db(), 'chunks', 'readwrite', (s) => void s.delete(IDBKeyRange.bound(chunkKey(id, 0), chunkKey(id, 999999))));
};

/** Efface les enregistrements de cahiers qui n'existent plus, même dans la Corbeille. */
export const cleanupRecordings = async (notebookIds) => {
  for (const rec of await listAllRecordings()) if (!notebookIds.has(rec.notebookId)) await deleteRecording(rec.id);
};
