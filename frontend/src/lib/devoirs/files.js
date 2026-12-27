/** Devoirs : passer d'un fichier à un cahier (pour écrire dessus) et d'un cahier à un PDF (pour l'envoyer). */
import { newNotebook, newPdfPage } from '../../mock/mock';
import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { notebookToPdfBlob } from '../exportNotebookPdf';

const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

/** Les pages d'un PDF, gardées sur l'appareil. */
const pdfPages = async (blob, title) => {
  const { backgrounds } = await parsePdfArrayBuffer(await blob.arrayBuffer(), title);
  const refs = await prepareImportedBackgrounds(backgrounds, blob);
  if (!refs) throw new Error('Plus assez de place sur cet appareil pour ouvrir ce document.');
  return refs.map((bg) => newPdfPage(bg));
};

/** Le sujet d'un devoir : à côté du cahier, jamais dans ses pages. */
export const sujetFromPdf = async (blob, titre) => ({ titre, pages: await pdfPages(blob, titre) });

/** Un cahier dont les pages sont celles d'une copie (PDF) ; `devoir` le rattache au devoir. */
export const notebookFromPdf = async (blob, title, devoir, sujet = null) => {
  const pages = await pdfPages(blob, title);
  const now = Date.now();
  return {
    id: uid('nb'),
    title,
    cover: 'cover-paper',
    pageTemplate: 'blank',
    sourceType: 'pdf',
    folderId: null,
    pinned: false,
    devoir,
    ...(sujet ? { sujet } : {}),
    sections: [{ id: uid('sec'), title: 'Devoir', pages }],
    updatedAt: now,
    createdAt: now,
  };
};

/** Le travail de l'élève : un cahier vierge à lignes. */
export const blankWork = (title, devoir, sujet = null) =>
  ({ ...newNotebook(title, 'cover-blue', 'seyes'), devoir, ...(sujet ? { sujet } : {}) });

export const copyToPdf = (notebook) => notebookToPdfBlob(notebook);

export const findWork = (notebooks, devoirId) =>
  notebooks.find((n) => n.devoir?.id === devoirId && n.devoir.kind === 'travail');
