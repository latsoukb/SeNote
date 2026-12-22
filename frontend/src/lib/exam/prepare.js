/** Préparation d'une épreuve à partir d'un document de la Bibliothèque. */
import { documentUrl } from '../bibliotheque/catalogue';
import { fetchWithProgress, originOf } from '../bibliotheque/download';
import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { analysePages } from './analyse';

const readTexts = async (buffer) => {
  const pdfjs = await import('pdfjs-dist/webpack.mjs');
  const task = pdfjs.getDocument({ data: buffer });
  try {
    const pdf = await task.promise;
    const texts = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const content = await (await pdf.getPage(i)).getTextContent();
      texts.push(content.items.map((t) => `${t.str}${t.hasEOL ? '\n' : ' '}`).join('').replace(/[ \t]+/g, ' '));
    }
    return texts;
  } finally {
    task.destroy?.();
  }
};

/** Télécharge le PDF et lit le sujet. La durée et le barème du catalogue priment sur ceux du texte. */
export const loadExam = async (doc, onProgress) => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Pas de connexion : le sujet ne peut pas être téléchargé.');
  }
  const buffer = await fetchWithProgress(documentUrl(doc), onProgress);
  const info = analysePages(await readTexts(buffer.slice(0)));
  return { buffer, ...info, durationMin: Number(doc.duree) || info.durationMin };
};

/** Fonds des seules pages du sujet (le corrigé ne doit pas apparaître pendant l'épreuve). */
export const subjectBackgrounds = async (doc, exam) => {
  const original = new Blob([exam.buffer.slice(0)], { type: 'application/pdf' });
  const { backgrounds } = await parsePdfArrayBuffer(exam.buffer.slice(0), doc.titre);
  const refs = await prepareImportedBackgrounds(backgrounds.slice(0, exam.subjectPages), original);
  if (!refs) throw new Error('Plus assez de place sur la tablette : supprime des documents importés avant.');
  return refs;
};

export { originOf };
