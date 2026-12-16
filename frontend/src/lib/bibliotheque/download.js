import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { documentUrl } from './catalogue';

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

/**
 * Télécharge un document de la Bibliothèque et prépare ses pages pour un cahier.
 * `onStep({ phase: 'download' | 'convert' | 'store', progress })`.
 * Renvoie les références des fonds de page (ADR 0002).
 */
export const downloadDocumentPages = async (doc, onStep) => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Pas de connexion : le téléchargement reprendra quand la tablette sera en ligne.');
  }
  const buffer = await fetchWithProgress(documentUrl(doc), (p) => onStep?.({ phase: 'download', progress: p }));
  // L'original est copié avant la lecture : le lecteur PDF s'approprie les données qu'on lui donne.
  const original = new Blob([buffer.slice(0)], { type: 'application/pdf' });
  const { backgrounds } = await parsePdfArrayBuffer(buffer, doc.titre, (i, n) =>
    onStep?.({ phase: 'convert', progress: i / n })
  );
  onStep?.({ phase: 'store', progress: 1 });
  const refs = await prepareImportedBackgrounds(backgrounds, original);
  if (!refs) throw new Error('Plus assez de place sur la tablette : supprime des documents importés avant.');
  return refs;
};

/** Origine d'un cahier ou d'un intercalaire venu de la Bibliothèque. */
export const originOf = (doc) => ({
  bibliothequeId: doc.id,
  titre: doc.titre,
  source: doc.source,
  licence: doc.licence,
});
