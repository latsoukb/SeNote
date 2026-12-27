import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import ActionButton from '../ui/action-button';
import ProviderPill from '../senia/ProviderPill';
import { useSettingsLauncher } from '../TabletShell';
import { useNotes } from '../../context/NotesContext';
import { correctCopy, MAX_SENT_PAGES } from '../../lib/exam/correction';
import { formatDuration, updateResult } from '../../lib/exam/store';
import { QuotaError } from '../../lib/senia/publicProvider';
import { useSeniaEnabled } from '../../lib/senia/access';
import PdfViewer from '../bibliotheque/PdfViewer';
import { useCatalogue } from '../../lib/bibliotheque/catalogue';
import { userMessage } from '../../lib/userMessage';

const Markdown = React.lazy(() => import('../senia/Markdown'));

/** Enregistrement interrompu (application fermée juste après avoir rendu). */
const isStale = (r) => r.status === 'saving' && Date.now() - r.date > 60000;

export const scoreText = (r) =>
  r.score != null
    ? `${String(r.score).replace('.', ',')}/${r.outOf}`
    : r.status === 'empty'
      ? 'Copie vide'
      : r.status === 'lost' || isStale(r)
        ? 'Non enregistrée'
      : r.status === 'done'
        ? 'Sans note'
        : 'À corriger';

/** Résultat d'une épreuve : envoi volontaire de la copie, puis correction et note. */
const ExamResult = ({ result, level, onBack }) => {
  const { notebooks } = useNotes();
  const { openSettings, settingsDialog } = useSettingsLauncher();
  const [live, setLive] = useState(null); // texte en cours d'écriture
  const [error, setError] = useState(null);
  const abort = useRef(null);
  // Le corrigé officiel, seulement ici : la copie est rendue.
  const { data } = useCatalogue();
  const [reading, setReading] = useState(null);
  const subject = data?.documents.find((d) => d.id === result.docId);
  const answerKey = subject?.corrige ? data.documents.find((d) => d.id === subject.corrige) : null;
  useEffect(() => () => abort.current?.abort(), []);
  const hasNotebook = notebooks.some((n) => n.id === result.notebookId);
  const sending = live !== null;
  // École : SeNia reste réservée aux adultes ; sans elle, la copie ne part nulle part.
  const seniaOn = useSeniaEnabled();

  const send = async () => {
    if (abort.current) return;
    abort.current = new AbortController();
    setError(null);
    setLive('');
    try {
      const reply = await correctCopy(result, { level, onDelta: setLive, signal: abort.current.signal });
      updateResult(result.id, { status: 'done', ...reply });
    } catch (e) {
      if (e?.name === 'AbortError') return;
      setError(
        e instanceof QuotaError
          ? `Tu as utilisé tes ${e.limit} messages SeNia d’aujourd’hui. Ta copie est gardée : reviens demain ou connecte Gemini.`
          : `${userMessage(e, 'SeNia ne répond pas pour le moment')}. Ta copie est gardée.`
      );
    } finally {
      abort.current = null;
      setLive(null);
    }
  };

  const text = result.correction || live;
  return (
    <div className="max-w-2xl">
      <ActionButton onClick={onBack}>
        <ChevronLeft size={18} aria-hidden="true" className="mr-1 inline" />
        Examens
      </ActionButton>
      <h2 className="mt-4 type-title">{result.titre}</h2>
      <p className="type-footnote text-ui-label-2">
        {formatDuration(Math.max(1, Math.round(result.usedSec / 60)))} utilisées sur {formatDuration(result.durationMin)} · {result.pages} page{result.pages > 1 ? 's' : ''} écrite{result.pages > 1 ? 's' : ''}
      </p>

      {result.score != null ? (
        <div className="mt-4 rounded-2xl bg-ui-surface px-5 py-4 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
          <p className="text-4xl font-bold tabular-nums">{scoreText(result)}</p>
          <p className="type-caption text-ui-label-2">Note indicative, donnée par une IA : vérifie avec le corrigé ou ton enseignant.</p>
        </div>
      ) : null}
      {result.status === 'done' && result.score == null ? (
        <p className="mt-4 type-callout text-ui-label-2">{result.reason || 'SeNia n’a pas donné de note lisible.'} Lis sa correction ci-dessous.</p>
      ) : null}
      {result.status === 'empty' ? <p className="mt-4 type-callout">Ta copie est vide : il n’y a rien à corriger.</p> : null}
      {result.status === 'saving' && !isStale(result) ? <p role="status" className="mt-4 type-callout">Ta copie est enregistrée pour la correction…</p> : null}
      {result.status === 'lost' || isStale(result) ? <p className="mt-4 type-callout">La copie n’a pas pu être enregistrée pour la correction. Elle reste dans ton cahier.</p> : null}

      {result.status === 'todo' && !sending && !seniaOn ? (
        <p className="mt-4 type-callout text-ui-label-2">SeNia est désactivée sur cette tablette : ta copie reste dans ton cahier.</p>
      ) : null}
      {result.status === 'todo' && !sending && seniaOn ? (
        <div className="mt-4 rounded-2xl bg-ui-fill/10 px-4 py-3">
          <p className="type-footnote text-ui-label-2">
            En touchant ce bouton, les pages écrites de ta copie et le sujet sont envoyés à un service d’IA en ligne. Cela compte pour un message SeNia.
            {result.pages > MAX_SENT_PAGES ? ` Seules les ${MAX_SENT_PAGES} premières pages écrites seront envoyées.` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton variant="primary" onClick={send}>
              Envoyer à SeNia pour correction
            </ActionButton>
            {error ? <ActionButton onClick={() => openSettings('ia')}>Connecte Gemini</ActionButton> : null}
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 type-callout text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {sending && !live ? (
        <p role="status" className="mt-4 type-callout text-ui-label-2">
          SeNia lit ta copie…
        </p>
      ) : null}

      {text ? (
        <section className="mt-4 rounded-2xl bg-ui-surface px-5 py-4 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]" aria-label="Correction">
          <p className="mb-2 type-caption font-semibold">
            Correction de SeNia
            {result.via === 'byok' ? <ProviderPill provider={result.provider} /> : null}
          </p>
          <React.Suspense fallback={<p className="whitespace-pre-wrap type-callout">{text}</p>}>
            <Markdown text={text} />
          </React.Suspense>
        </section>
      ) : null}

      {answerKey ? (
        <p className="mt-4">
          <ActionButton onClick={() => setReading(answerKey)}>Ouvrir le corrigé officiel</ActionButton>
        </p>
      ) : null}
      {reading ? <PdfViewer doc={reading} onClose={() => setReading(null)} /> : null}

      {hasNotebook ? (
        <p className="mt-4">
          <Link to={`/notebook/${result.notebookId}`} className="inline-flex min-h-11 items-center type-body font-semibold text-brand-600 dark:text-brand-400">
            Voir ma copie
          </Link>
        </p>
      ) : null}
      {settingsDialog}
    </div>
  );
};

export default ExamResult;
