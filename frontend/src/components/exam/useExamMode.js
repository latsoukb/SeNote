import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isPublicEdition } from '../../lib/edition';
import { clearSession, useExamSession } from '../../lib/exam/store';
import { examStore } from '../../lib/exam/correction';
import { submitExam } from '../../lib/exam/submit';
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
    submitExam(current, live.current.notebook, endedAt);
    exitFullscreen();
    navigate(`/?view=examens&resultat=${current.id}`, { replace: true });
    running.current = false;
    setFinishing(false);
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
