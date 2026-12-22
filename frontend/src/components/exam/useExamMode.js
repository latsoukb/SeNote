import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { isPublicEdition } from '../../lib/edition';
import { addResult, clearSession, useExamSession } from '../../lib/exam/store';
import { examStore, freezeCopy, writtenPages } from '../../lib/exam/correction';
import { exitFullscreen } from '../../lib/exam/fullscreen';

/** L'éditeur est-il en épreuve pour ce cahier, et comment la clore. */
export const useExamMode = (notebook) => {
  const session = useExamSession();
  const exam = isPublicEdition() && session && notebook && session.notebookId === notebook.id ? session : null;
  const navigate = useNavigate();
  const [finishing, setFinishing] = useState(false);
  const live = useRef({});
  live.current = { exam, notebook };
  const running = useRef(false);

  const finish = useCallback(async () => {
    const { exam: current } = live.current;
    if (!current || running.current) return;
    running.current = true;
    setFinishing(true);
    const endedAt = Math.min(Date.now(), current.endsAt);
    // Laisse le dernier trait s'enregistrer avant de figer la copie.
    await new Promise((r) => setTimeout(r, 150));
    const copy = live.current.notebook;
    let frozen;
    try {
      frozen = await freezeCopy(current.id, copy);
    } catch {
      frozen = { pages: writtenPages(copy).length, saved: false };
    }
    addResult({
      id: current.id,
      titre: current.titre,
      docId: current.docId,
      notebookId: current.notebookId,
      outOf: current.outOf,
      date: endedAt,
      durationMin: current.durationMin,
      usedSec: Math.round((endedAt - current.startedAt) / 1000),
      pages: frozen.pages,
      status: !frozen.pages ? 'empty' : frozen.saved ? 'todo' : 'lost',
      score: null,
    });
    if (!frozen.saved) toast.error('Copie non enregistrée pour la correction : l’appareil manque de place.');
    clearSession();
    exitFullscreen();
    navigate(`/?view=examens&resultat=${current.id}`, { replace: true });
  }, [navigate]);

  const abandon = useCallback(() => {
    const { exam: current } = live.current;
    if (!current) return;
    examStore.remove(`sujet:${current.id}`);
    clearSession();
    exitFullscreen();
    navigate('/?view=examens', { replace: true });
  }, [navigate]);

  return { exam, finishing, finish, abandon };
};
