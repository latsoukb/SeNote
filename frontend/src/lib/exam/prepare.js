/** Préparation d'une épreuve à partir d'un document de la Bibliothèque. */
import { originOf } from '../bibliotheque/download';
import { getDocumentBuffer } from '../bibliotheque/files';
import { parsePdfArrayBuffer, prepareImportedBackgrounds } from '../pdfImport';
import { analysePages } from './analyse';

const readTexts = async (buffer) => {
  const pdfjs = await import('../pdfjs');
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

/** Ouvre le PDF (gardé sur l'appareil ou téléchargé) et lit le sujet. */
export const loadExam = async (doc, onProgress) => {
  const buffer = await getDocumentBuffer(doc, onProgress);
  const info = analysePages(await readTexts(buffer.slice(0)));
  return { buffer, ...info, durationMin: Number(doc.duree) || info.durationMin };
};

/**
 * Texte du corrigé publié à part, pour la correction après le rendu. Il n'est jamais montré pendant
 * l'épreuve. Sans lui (hors ligne, illisible), la correction se fait sur le sujet seul.
 */
export const loadAnswerKey = async (doc) => {
  if (!doc) return '';
  try {
    return (await readTexts(await getDocumentBuffer(doc))).join('\n').trim();
  } catch {
    return '';
  }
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
