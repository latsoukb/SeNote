/** Rendre la copie : l'épreuve s'arrête tout de suite, les images de la copie se préparent ensuite. */
import { toast } from 'sonner';
import { freezeCopy, writtenPages } from './correction';
import { addResult, clearSession, updateResult } from './store';

export const FREEZE_TIMEOUT_MS = 20000;

const withTimeout = (promise, ms) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Copie d’examen : enregistrement sans réponse')), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(t));
  });

/**
 * Note le résultat et clôt la séance avant tout travail lent : un enregistrement
 * bloqué ne doit jamais retenir l'élève en mode examen. Renvoie la promesse de
 * l'enregistrement.
 */
export const submitExam = (session, notebook, endedAt) => {
  const written = writtenPages(notebook).length;
  addResult({
    id: session.id,
    titre: session.titre,
    docId: session.docId,
    notebookId: session.notebookId,
    outOf: session.outOf,
    date: endedAt,
    durationMin: session.durationMin,
    usedSec: Math.round((endedAt - session.startedAt) / 1000),
    pages: written,
    status: written ? 'saving' : 'empty',
    score: null,
  });
  clearSession();
  if (!written) return Promise.resolve();
  const lost = () => {
    updateResult(session.id, { status: 'lost' });
    toast.error('Copie non enregistrée pour la correction. Elle reste dans ton cahier.');
  };
  return withTimeout(freezeCopy(session.id, notebook), FREEZE_TIMEOUT_MS).then(
    ({ saved }) => (saved ? updateResult(session.id, { status: 'todo' }) : lost()),
    (e) => {
      lost();
      window.reportError?.(e); // remonte dans Sentry pour pouvoir la nommer
    }
  );
};
