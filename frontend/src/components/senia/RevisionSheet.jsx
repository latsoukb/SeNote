import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import Icon from '../ui/icon';
import IconButton from '../ui/icon-button';
import Segmented from '../ui/segmented';
import Markdown from './Markdown';
import { useSenia } from '../../context/SeniaContext';
import { makeId } from '../../lib/id';
import { notifyUndo } from '../../lib/notify';
import { track } from '../../lib/telemetry';
import { QuotaError, SeniaServiceError, ByokError } from '../../lib/senia/publicProvider';
import {
  MAX_REVISION_PAGES,
  REVISION_KINDS,
  RevisionError,
  cardOrder,
  deleteRevision,
  listRevisions,
  prepareRevision,
  saveRevision,
} from '../../lib/senia/revision';

const KINDS = Object.entries(REVISION_KINDS).map(([id, k]) => ({ id, ...k }));
const dateOf = (ms) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const pagesLabel = (from, to) => (from === to ? `Page ${from}` : `Pages ${from} à ${to}`);

const messageOf = (err) => {
  if (err instanceof QuotaError) return 'Tu as utilisé tous tes messages SeNia du jour. Réessaie demain, ou connecte Gemini dans les Réglages.';
  if (err instanceof RevisionError || err instanceof SeniaServiceError || err instanceof ByokError) return err.message;
  return 'La révision n’a pas pu être préparée. Réessaie.';
};

/* ── Fiches ── */
const Cards = ({ revision, onChange }) => {
  const [order, setOrder] = useState(() => cardOrder(revision.items));
  const [pos, setPos] = useState(0);
  const [shown, setShown] = useState(false);
  const known = revision.items.filter((c) => c.known).length;
  const card = revision.items[order[pos]];

  const answer = (isKnown) => {
    const items = revision.items.map((c, i) => (i === order[pos] ? { ...c, known: isKnown } : c));
    onChange({ ...revision, items });
    setShown(false);
    setPos((p) => p + 1);
  };

  if (!card) {
    return (
      <div className="py-8 text-center">
        <p className="type-title">{known} sur {revision.items.length}</p>
        <p className="mt-1 type-callout text-ui-label-2">
          {known === revision.items.length ? 'Tu sais toutes les fiches.' : 'Les fiches à revoir reviendront en premier.'}
        </p>
        <ActionButton
          className="mt-5"
          icon={RotateCcw}
          onClick={() => {
            setOrder(cardOrder(revision.items));
            setPos(0);
          }}
        >
          Recommencer
        </ActionButton>
      </div>
    );
  }
  return (
    <div className="pb-2">
      <p className="pb-2 type-footnote tabular-nums text-ui-label-2" aria-live="polite">Fiche {pos + 1} sur {order.length}</p>
      <div className="flex min-h-[14rem] flex-col justify-center rounded-2xl bg-ui-surface p-5 text-center shadow-[0_1px_4px_rgb(0_0_0/0.12)]">
        <div className="type-headline"><Markdown text={card.q} /></div>
        {shown ? (
          <div className="mt-4 border-t border-ui-separator pt-4 type-body" aria-live="polite"><Markdown text={card.r} /></div>
        ) : null}
      </div>
      <div className="mt-4 flex gap-2">
        {shown ? (
          <>
            <ActionButton className="flex-1" onClick={() => answer(false)}>À revoir</ActionButton>
            <ActionButton className="flex-1" variant="primary" onClick={() => answer(true)}>Je savais</ActionButton>
          </>
        ) : (
          <ActionButton className="flex-1" variant="primary" onClick={() => setShown(true)}>Voir la réponse</ActionButton>
        )}
      </div>
    </div>
  );
};

/* ── Quiz ── */
const Quiz = ({ revision, onChange }) => {
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);
  const question = revision.items[pos];
  const total = revision.items.length;

  if (!question) {
    return (
      <div className="py-8 text-center">
        <p className="type-title">{score} sur {total}</p>
        {revision.best != null ? <p className="mt-1 type-callout text-ui-label-2">Ton meilleur résultat : {revision.best} sur {total}</p> : null}
        <ActionButton
          className="mt-5"
          icon={RotateCcw}
          onClick={() => {
            setPos(0);
            setScore(0);
          }}
        >
          Recommencer
        </ActionButton>
      </div>
    );
  }

  const pick = (i) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === question.good) setScore((s) => s + 1);
  };
  const next = () => {
    if (pos === total - 1) onChange({ ...revision, best: Math.max(revision.best ?? 0, score) });
    setPicked(null);
    setPos((p) => p + 1);
  };

  return (
    <div className="pb-2">
      <p className="pb-2 type-footnote tabular-nums text-ui-label-2">Question {pos + 1} sur {total}</p>
      <div className="type-headline"><Markdown text={question.q} /></div>
      <ul className="mt-3 space-y-2">
        {question.choices.map((choice, i) => {
          const good = picked !== null && i === question.good;
          const wrong = picked === i && i !== question.good;
          return (
            <li key={choice}>
              <button
                type="button"
                onClick={() => pick(i)}
                aria-disabled={picked !== null}
                className={cn(
                  'flex min-h-12 w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left type-callout outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  good
                    ? 'border-emerald-600 bg-emerald-100 dark:border-emerald-500 dark:bg-emerald-950'
                    : wrong
                      ? 'border-red-600 bg-red-100 dark:border-red-500 dark:bg-red-950'
                      : 'border-ui-separator bg-ui-surface'
                )}
              >
                <span className="min-w-0 flex-1"><Markdown text={choice} /></span>
                {good ? <><Icon icon={Check} size="menu" /><span className="sr-only">Bonne réponse</span></> : null}
                {wrong ? <><Icon icon={X} size="menu" /><span className="sr-only">Ta réponse, fausse</span></> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {picked !== null ? (
        <div className="mt-3" aria-live="polite">
          {question.why ? <div className="type-callout text-ui-label-2"><Markdown text={question.why} /></div> : null}
          <ActionButton className="mt-3 w-full" variant="primary" onClick={next}>
            {pos === total - 1 ? 'Voir le résultat' : 'Question suivante'}
          </ActionButton>
        </div>
      ) : null}
    </div>
  );
};

const PageSelect = ({ label, value, count, onChange }) => (
  <label className="flex min-w-0 flex-1 items-center gap-2 type-callout">
    <span className="shrink-0 text-ui-label-2">{label}</span>
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="min-h-11 min-w-0 flex-1 rounded-xl bg-ui-fill/15 px-3 type-callout text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      {Array.from({ length: count }, (_, i) => (
        <option key={i} value={i + 1}>{i + 1}</option>
      ))}
    </select>
  </label>
);

/**
 * « Réviser avec SeNia » : choisir des pages, puis un résumé, des fiches ou un quiz sur le cours.
 * Rien n'est écrit dans le cahier.
 */
const RevisionSheet = ({ open, onOpenChange, notebook, pages, pageIndex, live }) => {
  const { level } = useSenia();
  const [kind, setKind] = useState('fiches');
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(null);
  const [saved, setSaved] = useState([]);
  const abort = useRef(null);
  const notebookId = notebook.id;

  useEffect(() => {
    if (!open) {
      abort.current?.abort();
      return;
    }
    setFrom(pageIndex + 1);
    setTo(pageIndex + 1);
    setError('');
    setRevision(null);
    setSaved(listRevisions(notebookId));
  }, [open, notebookId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => abort.current?.abort(), []);

  const count = to - from + 1;
  const tooMany = count > MAX_REVISION_PAGES;

  const keep = (r) => {
    saveRevision(r);
    setRevision(r);
    setSaved(listRevisions(notebookId));
  };

  const prepare = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await prepareRevision({ kind, pages: pages.slice(from - 1, to), level, live, signal: controller.signal });
      if (controller.signal.aborted) return;
      track('senia_used', { mode: `revision_${kind}` });
      keep({ id: makeId('rev'), notebookId, kind, from, to, at: Date.now(), ...(result.text ? { text: result.text } : { items: result.items }) });
    } catch (err) {
      if (!controller.signal.aborted) setError(messageOf(err));
    } finally {
      if (abort.current === controller) setBusy(false);
    }
  };

  const remove = (r) => {
    deleteRevision(r.id);
    setSaved(listRevisions(notebookId));
    notifyUndo('Révision supprimée', {
      onUndo: () => {
        saveRevision(r);
        setSaved(listRevisions(notebookId));
      },
    });
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={revision ? REVISION_KINDS[revision.kind].label : 'Réviser avec SeNia'}
      description={
        revision
          ? `${pagesLabel(revision.from, revision.to)} · SeNia peut se tromper : compare avec ton cours.`
          : 'À partir du cours écrit dans ce cahier. SeNia ne résout pas les exercices.'
      }
      footer={
        revision ? (
          <ActionButton icon={ArrowLeft} onClick={() => setRevision(null)}>Autre révision</ActionButton>
        ) : (
          <ActionButton variant="primary" disabled={busy || tooMany || !live} onClick={prepare}>
            {busy ? <Icon icon={Loader2} size="menu" className="animate-spin motion-reduce:animate-none" /> : null}
            {busy ? 'SeNia lit tes pages…' : 'Préparer'}
          </ActionButton>
        )
      }
    >
      {revision ? (
        // Une révision s'ouvre toujours à son début.
        <div data-vaul-no-drag key={revision.id}>
          {revision.kind === 'resume' ? <div className="pb-4 type-body"><Markdown text={revision.text} /></div> : null}
          {revision.kind === 'fiches' ? <Cards revision={revision} onChange={keep} /> : null}
          {revision.kind === 'quiz' ? <Quiz revision={revision} onChange={keep} /> : null}
        </div>
      ) : (
        <div className="space-y-4 pb-3">
          {live ? null : <p className="type-callout">Connecte ton compte dans les Réglages pour réviser avec SeNia.</p>}
          <div>
            <Segmented label="Type de révision" value={kind} onChange={setKind} options={KINDS} />
            <p className="px-1 pt-2 type-footnote text-ui-label-2">{REVISION_KINDS[kind].hint}</p>
          </div>
          <div className="flex gap-3">
            <PageSelect label="De la page" value={from} count={pages.length} onChange={(n) => { setFrom(n); setTo((t) => Math.max(t, n)); }} />
            <PageSelect label="à" value={to} count={pages.length} onChange={(n) => { setTo(n); setFrom((f) => Math.min(f, n)); }} />
          </div>
          {tooMany ? <p className="type-footnote text-ui-destructive">{MAX_REVISION_PAGES} pages au plus à la fois.</p> : null}
          {error ? <p role="alert" className="type-callout text-ui-destructive">{error}</p> : null}
          <p className="type-footnote text-ui-label-2">L’image de ces pages est envoyée à SeNia. Une révision compte pour un message.</p>
          {saved.length ? (
            <section>
              <h3 className="pb-1 type-headline">Déjà préparées</h3>
              <ul className="divide-y divide-ui-separator">
                {saved.map((r) => (
                  <li key={r.id} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => setRevision(r)}
                      className="min-h-14 min-w-0 flex-1 rounded-xl py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      <span className="block type-callout font-semibold">{REVISION_KINDS[r.kind]?.label} · {pagesLabel(r.from, r.to)}</span>
                      <span className="block type-footnote text-ui-label-2">
                        {dateOf(r.at)}
                        {r.kind === 'fiches' ? ` · ${r.items.filter((c) => c.known).length} sur ${r.items.length} sues` : ''}
                        {r.kind === 'quiz' && r.best != null ? ` · meilleur résultat ${r.best} sur ${r.items.length}` : ''}
                      </span>
                    </button>
                    <IconButton icon={Trash2} size="menu" label="Supprimer cette révision" onClick={() => remove(r)} className="text-ui-label-2" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </BottomSheet>
  );
};

export default RevisionSheet;
