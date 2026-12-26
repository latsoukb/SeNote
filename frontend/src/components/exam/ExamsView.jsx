import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import ConfirmDialog from '../ui/confirm-dialog';
import IconButton from '../ui/icon-button';
import DocumentRow from '../bibliotheque/DocumentRow';
import { useNotes } from '../../context/NotesContext';
import { useEntitlement } from '../../context/EntitlementContext';
import { useSenia } from '../../context/SeniaContext';
import { coverForColor, useCatalogue } from '../../lib/bibliotheque/catalogue';
import { rankForClass, ranksOf } from '../../lib/bibliotheque/rangement';
import { getNotebookSections } from '../../lib/notebookSections';
import { loadAnswerKey, loadExam, originOf, subjectBackgrounds } from '../../lib/exam/prepare';
import { enterFullscreen } from '../../lib/exam/fullscreen';
import { examStore } from '../../lib/exam/correction';
import { formatDuration, removeResult, saveSession, useExamHistory } from '../../lib/exam/store';
import { useOpenNotebooks } from '../../context/OpenNotebooksContext';
import ExamResult, { scoreText } from './ExamResult';
import { userMessage } from '../../lib/userMessage';

const DEFAULT_DURATION = 60;

/** Fiche avant l'épreuve : ce qui sera montré, la durée, les règles. */
const SetupSheet = ({ doc, matiere, answerKey, onClose }) => {
  const navigate = useNavigate();
  const { importPdfNotebook, updateNotebookMeta, addPage, canCreateNotebook } = useNotes();
  const { updateNotebookSession } = useOpenNotebooks();
  const { openPremium } = useEntitlement();
  const [exam, setExam] = useState(null);
  const [error, setError] = useState(null);
  const [minutes, setMinutes] = useState(DEFAULT_DURATION);
  const [starting, setStarting] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    loadExam(doc).then(
      (e) => {
        if (!alive) return;
        setExam(e);
        if (e.durationMin) setMinutes(e.durationMin);
      },
      (e) => alive && setError(userMessage(e, 'Le sujet n’a pas pu être ouvert. Vérifie ta connexion, puis réessaie.'))
    );
    return () => {
      alive = false;
    };
  }, [doc]);

  const start = async () => {
    if (running.current || !exam) return;
    if (!canCreateNotebook) {
      openPremium('limit');
      return;
    }
    running.current = true;
    setStarting(true);
    enterFullscreen(); // dans le geste de l'utilisateur, sinon le navigateur refuse
    try {
      const refs = await subjectBackgrounds(doc, exam);
      const day = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      const nb = importPdfNotebook(`Examen : ${doc.titre} (${day})`, refs, coverForColor(matiere?.couleur));
      if (!nb) throw new Error('Impossible de créer la copie.');
      updateNotebookMeta(nb.id, { origine: originOf(doc) });
      addPage(nb.id, getNotebookSections(nb)[0].id, 'seyes'); // page de réponse
      const id = `ex-${Date.now().toString(36)}`;
      const correction = exam.correction || (await loadAnswerKey(answerKey));
      await examStore.set(`sujet:${id}`, { subject: exam.subject, correction });
      const now = Date.now();
      saveSession({
        id,
        docId: doc.id,
        titre: doc.titre,
        notebookId: nb.id,
        outOf: exam.outOf,
        subjectPages: exam.subjectPages,
        durationMin: minutes,
        startedAt: now,
        endsAt: now + minutes * 60000,
      });
      // La copie s'ouvre sur la page de réponse ; le sujet flotte à côté.
      updateNotebookSession(nb.id, { currentPageIdx: exam.subjectPages });
      navigate(`/notebook/${nb.id}`);
    } catch (e) {
      toast.error('L’examen n’a pas pu commencer', { description: userMessage(e) });
      running.current = false;
      setStarting(false);
    }
  };

  const change = (delta) => setMinutes((m) => Math.min(360, Math.max(5, m + delta)));
  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && !starting && onClose()}
      title={doc.titre}
      description={matiere?.libelle}
      footer={
        <>
          <ActionButton disabled={starting} onClick={onClose}>
            Annuler
          </ActionButton>
          <ActionButton variant="primary" disabled={!exam || starting} onClick={start}>
            {starting ? 'Préparation…' : 'Commencer l’examen'}
          </ActionButton>
        </>
      }
    >
      {error ? (
        <p role="alert" className="type-callout text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : !exam ? (
        <p role="status" className="type-callout text-ui-label-2">
          Lecture du sujet…
        </p>
      ) : (
        <div className="space-y-4">
          <p className="type-callout">
            Sujet : {exam.subjectPages} page{exam.subjectPages > 1 ? 's' : ''}
            {exam.correction ? '. Le corrigé est mis de côté jusqu’à la correction.' : '.'}
          </p>
          <div className="flex items-center gap-2 rounded-2xl bg-ui-fill/10 px-3 py-2">
            <p className="min-w-0 flex-1 type-body">
              Durée
              <span className="block type-caption text-ui-label-2">
                {exam.durationMin ? 'Durée annoncée par le sujet' : 'Le sujet n’annonce pas de durée : règle-la'}
              </span>
            </p>
            <IconButton icon={Minus} label="5 minutes de moins" onClick={() => change(-5)} />
            <output className="w-16 text-center type-headline tabular-nums">{formatDuration(minutes)}</output>
            <IconButton icon={Plus} label="5 minutes de plus" onClick={() => change(5)} />
          </div>
          <ul className="list-disc space-y-1 pl-5 type-footnote text-ui-label-2">
            <li>Plein écran, sans SeNia, sans autre document, sans insertion d’image.</li>
            <li>Le temps continue même si tu fermes l’application.</li>
            <li>À la fin, tu choisis d’envoyer ou non ta copie à SeNia pour la corriger.</li>
          </ul>
        </div>
      )}
    </BottomSheet>
  );
};

const ExamsView = () => {
  const catalogue = useCatalogue();
  const history = useExamHistory();
  const { level } = useSenia();
  const [params, setParams] = useSearchParams();
  const [picked, setPicked] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const resultId = params.get('resultat');
  const result = history.find((r) => r.id === resultId);

  const matieres = useMemo(() => new Map((catalogue.data?.matieres || []).map((m) => [m.id, m])), [catalogue.data]);
  // Les sujets : ceux du niveau de l'élève, les plus récents d'abord. Les autres se choisissent dans la Bibliothèque.
  const byId = useMemo(() => new Map((catalogue.data?.documents || []).map((d) => [d.id, d])), [catalogue.data]);
  const docs = useMemo(() => {
    const rang = rankForClass(level?.level);
    return (catalogue.data?.documents || [])
      .filter((d) => d.genre === 'sujet' && ranksOf(d).includes(rang))
      .sort((a, b) => (b.annee || 0) - (a.annee || 0))
      .slice(0, 12);
  }, [catalogue.data, level]);
  // « Passer en examen » depuis la Bibliothèque : la fiche s'ouvre sur ce sujet.
  const asked = params.get('sujet');
  useEffect(() => {
    if (asked && byId.has(asked)) setPicked(byId.get(asked));
  }, [asked, byId]);
  const closeSetup = () => {
    setPicked(null);
    if (asked) setParams({ view: 'examens' }, { replace: true });
  };

  const open = (id) => setParams(id ? { view: 'examens', resultat: id } : { view: 'examens' }, { replace: true });

  if (result) return <ExamResult result={result} level={level} onBack={() => open(null)} />;

  return (
    <div>
      <h2 className="mb-3 type-headline">Choisir une épreuve</h2>
      <ActionButton variant="primary" className="mb-3" onClick={() => setParams({ view: 'bibliotheque', epreuves: '1' }, { replace: true })}>
        Choisir une épreuve dans la Bibliothèque
      </ActionButton>
      {docs.length ? (
        <>
          <p className="mb-2 type-footnote text-ui-label-2">Les plus récentes pour ton niveau :</p>
          <ul className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
            {docs.map((d) => (
              <DocumentRow key={d.id} doc={d} matiere={matieres.get(d.matiere)?.libelle} onOpen={() => setPicked(d)} />
            ))}
          </ul>
        </>
      ) : catalogue.status === 'error' ? (
        <p role="status" className="type-callout text-ui-label-2">La Bibliothèque est injoignable : vérifie ta connexion.</p>
      ) : null}

      <h2 className="mb-2 mt-8 type-headline">Mes résultats</h2>
      {history.length ? (
        <ul className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
          {history.map((r) => (
            <li key={r.id} className="flex items-center gap-2 border-b border-ui-separator/60 pr-2 last:border-b-0">
              <button
                type="button"
                onClick={() => open(r.id)}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate type-body">{r.titre}</span>
                  <span className="block truncate type-caption text-ui-label-2">
                    {new Date(r.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} · {formatDuration(Math.max(1, Math.round(r.usedSec / 60)))} sur {formatDuration(r.durationMin)}
                  </span>
                </span>
                <span className={cn('shrink-0 type-headline tabular-nums', r.score == null && 'type-footnote font-normal text-ui-label-2')}>{scoreText(r)}</span>
              </button>
              <IconButton icon={Trash2} label={`Supprimer le résultat ${r.titre}`} onClick={() => setToDelete(r)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="type-callout text-ui-label-2">Tes notes apparaîtront ici après ton premier examen.</p>
      )}

      {picked ? <SetupSheet key={picked.id} doc={picked} matiere={matieres.get(picked.matiere)} answerKey={byId.get(picked.corrige)} onClose={closeSetup} /> : null}
      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Supprimer ce résultat ?"
        description="La note et la correction seront effacées. Le cahier reste dans tes cahiers."
        confirmLabel="Supprimer"
        onConfirm={() => {
          examStore.remove(`copie:${toDelete.id}`);
          examStore.remove(`sujet:${toDelete.id}`);
          removeResult(toDelete.id);
        }}
      />
    </div>
  );
};

export default ExamsView;
