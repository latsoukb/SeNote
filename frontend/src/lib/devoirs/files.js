/** Devoirs : passer d'un fichier à un cahier (pour écrire dessus) et d'un cahier à un PDF (pour l'envoyer). */
import { newNotebook, newPdfPage } from '../../mock/mock';
import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { notebookToPdfBlob } from '../exportNotebookPdf';
import { isPageImageRef, restorePageImage } from '../pageImages';
import { downloadFile } from './api';

const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

/** Les pages d'un PDF, gardées sur l'appareil. */
const pdfPages = async (blob, title) => {
  const { backgrounds } = await parsePdfArrayBuffer(await blob.arrayBuffer(), title);
  const refs = await prepareImportedBackgrounds(backgrounds, blob);
  if (!refs) throw new Error('Plus assez de place sur cet appareil pour ouvrir ce document.');
  return refs.map((bg) => newPdfPage(bg));
};

/**
 * Le sujet d'un devoir : à côté du cahier, jamais dans ses pages. `fichier` : sa place sur le serveur. S'il ne
 * peut pas être gardé ici (appareil plein, stockage en panne, coupure), le devoir commence quand même : le
 * sujet est relu en ligne à l'ouverture (`onlineSujet`).
 */
export const loadSujet = async (devoir) => {
  if (!devoir.file_path) return null;
  const sujet = { titre: devoir.title, fichier: devoir.file_path, pages: [] };
  try {
    return { ...sujet, pages: await pdfPages(await downloadFile(devoir.file_path), devoir.title) };
  } catch (e) {
    console.warn('Sujet non gardé sur cet appareil', e);
    return sujet;
  }
};

/** Le sujet relu sur le serveur, en mémoire. Ses images manquantes reprennent leur place sur l'appareil. */
export const onlineSujet = async (fichier, kept = []) => {
  const { backgrounds } = await parsePdfArrayBuffer(await (await downloadFile(fichier)).arrayBuffer(), 'Sujet');
  if (kept.length === backgrounds.length) {
    kept.forEach((p, i) => isPageImageRef(p.pdfBackground) && restorePageImage(p.pdfBackground, backgrounds[i]).catch(() => {}));
  }
  return backgrounds.map((bg) => newPdfPage(bg));
};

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
