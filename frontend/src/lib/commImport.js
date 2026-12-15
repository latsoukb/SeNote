import { COMM_TYPES } from './classSync';
import { parsePdfDataUrl, prepareImportedBackgrounds } from './pdfImport';
import { getCommAttachments } from './commAttachments';

/**
 * Pages importables d'un envoi du professeur (tous les fichiers). Chaque PDF
 * garde son original (export net) quand la tablette a la place ; le tableau
 * renvoyé porte `sourceDropped` si un original n'a pas pu être gardé.
 */
export const getCommBackgrounds = async (comm) => {
  const attachments = getCommAttachments(comm);
  const segments = [];

  for (const att of attachments) {
    const label = att.fileName || comm.title || 'Document';
    if ((att.type === COMM_TYPES.PDF || att.mimeType === 'application/pdf') && att.dataUrl) {
      const { backgrounds: pages } = await parsePdfDataUrl(att.dataUrl, label);
      const blob = await (await fetch(att.dataUrl)).blob();
      segments.push({ pages, source: blob });
    } else if ((att.type === COMM_TYPES.IMAGE || att.mimeType?.startsWith('image/')) && att.dataUrl) {
      segments.push({ pages: [att.dataUrl], source: null });
    }
  }

  if (!segments.length) return null;
  const out = [];
  let sourceDropped = false;
  for (const seg of segments) {
    const prepared = await prepareImportedBackgrounds(seg.pages, seg.source);
    if (!prepared) {
      throw new Error('Plus assez de place sur la tablette : supprime des documents importés avant.');
    }
    if (prepared.sourceDropped) sourceDropped = true;
    out.push(...prepared);
  }
  if (sourceDropped) out.sourceDropped = true;
  return out;
};

export { canImportComm } from './commAttachments';
