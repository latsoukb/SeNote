import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { getDocumentBuffer } from './files';

/**
 * Télécharge un document de la Bibliothèque et prépare ses pages pour un cahier.
 * `onStep({ phase: 'download' | 'convert' | 'store', progress })`.
 * Renvoie les références des fonds de page (ADR 0002).
 */
export const downloadDocumentPages = async (doc, onStep) => {
  const buffer = await getDocumentBuffer(doc, (p) => onStep?.({ phase: 'download', progress: p }));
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
