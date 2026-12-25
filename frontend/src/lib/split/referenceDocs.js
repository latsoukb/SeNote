import { parsePdfArrayBuffer } from '../pdfImport';
import { getDocumentBuffer } from '../bibliotheque/files';

/**
 * Documents de référence du mode Split. Ils vivent en mémoire seulement : ils n'entrent ni dans
 * un cahier, ni dans le stockage des cahiers, ni dans la sauvegarde. Les fermer ne laisse rien.
 */
const cache = new Map();

export const getCachedReference = (id) => cache.get(id) || null;

/** Télécharge un document de la Bibliothèque et prépare ses pages à l'affichage. `onStep({ phase, progress })`. */
export const loadReferenceDoc = async (doc, onStep) => {
  const cached = cache.get(doc.id);
  if (cached) return cached;
  const buffer = await getDocumentBuffer(doc, (p) => onStep?.({ phase: 'download', progress: p }));
  const { backgrounds } = await parsePdfArrayBuffer(buffer, doc.titre, (i, n) => onStep?.({ phase: 'convert', progress: i / n }));
  const ref = { id: doc.id, titre: doc.titre, pages: backgrounds };
  cache.set(doc.id, ref);
  return ref;
};
