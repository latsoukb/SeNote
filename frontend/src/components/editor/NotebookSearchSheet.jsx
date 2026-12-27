import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import Icon from '../ui/icon';
import { PAGES_PER_MESSAGE, loadInkIndex, pagesToRead, readPages, searchPages } from '../../lib/inkSearch';
import { QuotaError } from '../../lib/senia/publicProvider';

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** Chercher dans le cahier ouvert : texte tapé, et écriture une fois lue par SeNia. */
const NotebookSearchSheet = ({ open, onOpenChange, notebookId, pages, live, seniaEnabled, initialQuery = '', onGo }) => {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(() => new Map());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const input = useRef(null);
  const abort = useRef(null);

  useEffect(() => {
    if (!open) {
      abort.current?.abort();
      return undefined;
    }
    setQuery(initialQuery);
    setError('');
    let alive = true;
    loadInkIndex().then((m) => alive && setIndex(m)).catch(() => {});
    const t = setTimeout(() => input.current?.focus(), 350); // après l'arrivée de la feuille
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, initialQuery]);
  useEffect(() => () => abort.current?.abort(), []);

  const waiting = useMemo(() => (open ? pagesToRead(pages, index) : []), [open, pages, index]);
  const hits = useMemo(() => (open ? searchPages(pages, index, query) : []), [open, pages, index, query]);
  const messages = Math.ceil(waiting.length / PAGES_PER_MESSAGE);
  const canRead = seniaEnabled && live;

  const read = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setProgress(0);
    setError('');
    try {
      await readPages({ pages: waiting, notebookId, live, signal: controller.signal, onProgress: setProgress });
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof QuotaError ? 'Tu as utilisé tous tes messages SeNia du jour. Les pages déjà lues sont gardées.' : err.message || 'La lecture s’est arrêtée. Réessaie.');
    } finally {
      setIndex(await loadInkIndex().catch(() => index));
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Rechercher dans ce cahier">
      <div className="pb-4">
        <label className="flex min-h-12 items-center gap-2 rounded-2xl bg-ui-fill/15 px-4 focus-within:ring-2 focus-within:ring-brand-500">
          <Icon icon={Search} size="bar" className="text-ui-label-2" />
          <span className="sr-only">Mot à chercher</span>
          <input
            ref={input}
            type="search"
            value={query}
            enterKeyHint="search"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Mot écrit ou tapé"
            className="min-w-0 flex-1 bg-transparent type-body text-ui-label outline-none placeholder:text-ui-label-3"
          />
        </label>

        {query.trim().length >= 2 ? (
          <>
            <p className="px-1 pt-3 type-footnote text-ui-label-2" aria-live="polite">{hits.length ? plural(hits.length, 'résultat', 'résultats') : 'Aucun résultat'}</p>
            <ul className="divide-y divide-ui-separator">
              {hits.slice(0, 100).map((h, i) => (
                <li key={`${h.pageId}-${i}`}>
                  <button
                    type="button"
                    onClick={() => onGo(h)}
                    className="flex min-h-14 w-full items-baseline gap-3 rounded-xl px-1 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <span className="w-16 shrink-0 type-footnote tabular-nums text-ui-label-2">Page {h.pageIndex + 1}</span>
                    <span className="min-w-0 flex-1 type-callout [overflow-wrap:anywhere]">{h.excerpt}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {waiting.length ? (
          <section className="mt-4 border-t border-ui-separator pt-4">
            <h3 className="type-headline">{plural(waiting.length, 'page manuscrite', 'pages manuscrites')} à lire</h3>
            <p className="mt-1 type-callout text-ui-label-2">
              {canRead
                ? `SeNia les lit une fois, puis la recherche marche sans réseau. L’image des pages lui est envoyée ; cela compte pour ${plural(messages, 'message', 'messages')}.`
                : seniaEnabled
                  ? 'Connecte ton compte dans les Réglages pour que SeNia lise ton écriture. Le texte tapé se cherche déjà.'
                  : 'SeNia n’est pas activé sur cet appareil : seul le texte tapé se cherche.'}
            </p>
            {canRead ? (
              <ActionButton className="mt-3" disabled={busy} onClick={read}>
                {busy ? <Icon icon={Loader2} size="menu" className="animate-spin motion-reduce:animate-none" /> : null}
                {busy ? `Lecture… ${progress} sur ${Math.max(waiting.length, progress)}` : 'Lire mon écriture'}
              </ActionButton>
            ) : null}
            {error ? <p role="alert" className="mt-2 type-callout text-ui-destructive">{error}</p> : null}
          </section>
        ) : null}
      </div>
    </BottomSheet>
  );
};

export default NotebookSearchSheet;
