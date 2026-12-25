import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import ConfirmDialog from '../ui/confirm-dialog';
import EmptyState from '../ui/empty-state';
import IconButton from '../ui/icon-button';
import BookCard from '../bibliotheque/BookCard';
import { useNotes } from '../../context/NotesContext';
import { useEntitlement } from '../../context/EntitlementContext';
import { useSenia } from '../../context/SeniaContext';
import { coverForColor, useCatalogue } from '../../lib/bibliotheque/catalogue';
import { getNotebookSections } from '../../lib/notebookSections';
import { loadExam, originOf, subjectBackgrounds } from '../../lib/exam/prepare';
import { enterFullscreen } from '../../lib/exam/fullscreen';
import { examStore } from '../../lib/exam/correction';
import { formatDuration, removeResult, saveSession, useExamHistory } from '../../lib/exam/store';
import ExamResult, { scoreText } from './ExamResult';
import { userMessage } from '../../lib/userMessage';

const EXAM_TYPES = ['annale', 'devoir'];
const DEFAULT_DURATION = 60;

/** Fiche avant l'épreuve : ce qui sera montré, la durée, les règles. */
const SetupSheet = ({ doc, matiere, onClose }) => {
  const navigate = useNavigate();
  const { importPdfNotebook, updateNotebookMeta, addPage, canCreateNotebook } = useNotes();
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
      await examStore.set(`sujet:${id}`, { subject: exam.subject, correction: exam.correction });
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
            <li>Plein écran, sans SeNia, sans document à côté, sans insertion d’image.</li>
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
  // Annales et devoirs, ceux du niveau de l'étudiant d'abord.
  const docs = useMemo(() => {
    const mine = (d) => (level?.level && d.niveaux.includes(level.level) ? 0 : 1);
    return (catalogue.data?.documents || []).filter((d) => EXAM_TYPES.includes(d.type)).sort((a, b) => mine(a) - mine(b));
  }, [catalogue.data, level]);

  const open = (id) => setParams(id ? { view: 'examens', resultat: id } : { view: 'examens' }, { replace: true });

  if (result) return <ExamResult result={result} level={level} onBack={() => open(null)} />;

  return (
    <div>
      <h2 className="mb-3 type-headline">Choisir une épreuve</h2>
      {docs.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-5 gap-y-6">
          {docs.map((d) => (
            <BookCard key={d.id} doc={d} matiere={matieres.get(d.matiere)} onOpen={() => setPicked(d)} />
          ))}
        </div>
      ) : (
        <EmptyState title={catalogue.status === 'loading' ? 'Chargement…' : 'Aucune épreuve disponible'}>
          {catalogue.status === 'error'
            ? 'La Bibliothèque est injoignable : vérifie ta connexion.'
            : 'Les annales et devoirs de la Bibliothèque apparaîtront ici.'}
        </EmptyState>
      )}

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

      {picked ? <SetupSheet doc={picked} matiere={matieres.get(picked.matiere)} onClose={() => setPicked(null)} /> : null}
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
