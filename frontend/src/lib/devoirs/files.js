/** Devoirs : passer d'un fichier à un cahier (pour écrire dessus) et d'un cahier à un PDF (pour l'envoyer). */
import { PDFDocument } from 'pdf-lib';
import { newNotebook, newPdfPage } from '../../mock/mock';
import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { notebookToPdfBlob } from '../exportNotebookPdf';

const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

/** Sujet choisi par l'enseignant : un PDF tel quel, une photo mise sur une page. */
export const toPdfFile = async (file) => {
  if (file.type === 'application/pdf') return file;
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('Choisis un PDF, ou une image JPEG ou PNG.');
  const doc = await PDFDocument.create();
  const bytes = await file.arrayBuffer();
  const image = file.type === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const scale = Math.min(1, 595 / image.width);
  const page = doc.addPage([image.width * scale, image.height * scale]);
  page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  return new Blob([await doc.save()], { type: 'application/pdf' });
};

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

/** La correction en cours d'une copie : liée à la version remise, pas à une plus ancienne. */
export const findCorrection = (notebooks, devoirId, studentId, version) =>
  notebooks.find((n) => n.devoir?.id === devoirId && n.devoir.kind === 'correction'
    && n.devoir.studentId === studentId && n.devoir.version === version);
