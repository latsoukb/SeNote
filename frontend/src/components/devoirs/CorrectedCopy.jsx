import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import IconButton from '../ui/icon-button';
import ActionButton from '../ui/action-button';
import Segmented from '../ui/segmented';
import { downloadFile } from '../../lib/devoirs/api';
import { formatMark } from '../../lib/devoirs/status';
import { userMessage } from '../../lib/userMessage';

const PAGE_PX = 1240;
const VIEWS = [
  { id: 'after', label: 'Corrigée' },
  { id: 'before', label: 'Original' },
  { id: 'compare', label: 'Comparer' },
];

const openPdf = async (path) => {
  const [pdfjs, file] = await Promise.all([import('../../lib/pdfjs'), downloadFile(path)]);
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
};

/** Une page de PDF, dessinée quand elle approche de l'écran. */
const PdfPage = ({ doc, number, label, className, style }) => {
  const canvas = useRef(null);
  useEffect(() => {
    let task;
    let alive = true;
    const draw = async () => {
      const page = await doc.getPage(number);
      if (!alive || !canvas.current) return;
      const viewport = page.getViewport({ scale: PAGE_PX / page.getViewport({ scale: 1 }).width });
      canvas.current.width = Math.round(viewport.width);
      canvas.current.height = Math.round(viewport.height);
      task = page.render({ canvasContext: canvas.current.getContext('2d'), viewport });
      await task.promise;
    };
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      draw().catch(() => {}); // page quittée pendant le dessin
    }, { rootMargin: '600px' });
    seen.observe(canvas.current);
    return () => {
      alive = false;
      seen.disconnect();
      task?.cancel();
    };
  }, [doc, number]);
  return <canvas ref={canvas} role="img" aria-label={label} className={className} style={style} />;
};

/**
 * La copie rendue : le stylo rouge du professeur par-dessus, l'original intact, et les deux superposés
 * (à gauche du curseur avant, à droite après). Note et appréciation restent en haut.
 */
const CorrectedCopy = ({ devoir, onClose, onKeep, keeping }) => {
  const { copy } = devoir;
  const annotated = Boolean(copy.corrected_path);
  const [docs, setDocs] = useState(null); // { before, after, sizes }
  const [error, setError] = useState('');
  const [view, setView] = useState(annotated ? 'after' : 'before');
  const [cut, setCut] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const opened = [];
    const load = async () => {
      setError('');
      const keep = async (path) => {
        const doc = await openPdf(path);
        opened.push(doc);
        if (!alive) doc.destroy();
        return doc;
      };
      const [before, after] = await Promise.all([keep(copy.file_path), annotated ? keep(copy.corrected_path) : null]);
      const sizes = [];
      for (let n = 1; n <= Math.max(before.numPages, after?.numPages || 0); n += 1) {
        const { width, height } = (await (n <= before.numPages ? before : after).getPage(n)).getViewport({ scale: 1 });
        sizes.push(width / height);
      }
      if (alive) setDocs({ before, after, sizes });
    };
    load().catch((e) => alive && setError(userMessage(e, 'Ta copie n’a pas pu s’ouvrir. Vérifie ta connexion, puis réessaie.')));
    return () => {
      alive = false;
      opened.forEach((d) => d.destroy());
    };
  }, [copy.file_path, copy.corrected_path, annotated, attempt]);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()} className="fixed inset-0 z-[60] flex flex-col bg-ui-canvas text-ui-label outline-none">
          <header className="shrink-0 border-b border-ui-separator/70 bg-ui-surface px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1 pl-1">
                <Dialog.Title className="truncate type-headline">{devoir.title}</Dialog.Title>
                {copy.mark !== null ? <p className="type-title font-bold tabular-nums text-red-700 dark:text-red-400" data-testid="note">{formatMark(copy.mark, devoir.max_mark)}</p> : <p className="type-footnote text-ui-label-2">Sans note</p>}
              </div>
              <IconButton icon={ZoomOut} label="Réduire" disabled={zoom <= 1} onClick={() => setZoom((z) => z - 0.5)} />
              <IconButton icon={ZoomIn} label="Agrandir" disabled={zoom >= 3} onClick={() => setZoom((z) => z + 0.5)} />
              <IconButton icon={X} label="Fermer la copie" onClick={onClose} />
            </div>
            {copy.comment ? <p className="max-h-24 overflow-y-auto whitespace-pre-wrap px-1 type-callout">{copy.comment}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {annotated ? (
                <Segmented label="Version de la copie" value={view} onChange={setView} options={VIEWS} />
              ) : (
                <p className="min-w-0 flex-1 px-1 type-footnote text-ui-label-2">Ton professeur n’a rien écrit sur ta copie.</p>
              )}
              <ActionButton variant="secondary" onClick={onKeep} disabled={keeping}>{keeping ? 'Ouverture…' : 'Ouvrir en cahier'}</ActionButton>
            </div>
            {view === 'compare' ? (
              <label className="mt-2 flex min-h-11 items-center gap-3 px-1 type-footnote font-medium">
                Avant
                <input type="range" min="0" max="100" value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label="Limite entre avant et après" className="h-11 min-w-0 flex-1 accent-brand-600" />
                Après
              </label>
            ) : null}
          </header>
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain p-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {error ? (
              <div role="alert" className="py-10 text-center">
                <p className="mb-3 type-body">{error}</p>
                <ActionButton variant="primary" onClick={() => setAttempt((n) => n + 1)}>Réessayer</ActionButton>
              </div>
            ) : !docs ? (
              <p role="status" className="py-10 text-center type-body text-ui-label-2">Ouverture de ta copie…</p>
            ) : (
              <div className="mx-auto space-y-4" style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 52}rem` }}>
                {docs.sizes.map((ratio, i) => {
                  const n = i + 1;
                  const hasAfter = docs.after && n <= docs.after.numPages;
                  const showBefore = n <= docs.before.numPages && (view !== 'after' || !hasAfter);
                  return (
                    <div key={n} className="relative overflow-hidden bg-white shadow-md" style={{ aspectRatio: ratio }}>
                      {showBefore ? <PdfPage doc={docs.before} number={n} label={`Page ${n}, avant correction`} className="absolute inset-0 h-full w-full" /> : null}
                      {hasAfter && view !== 'before' ? (
                        <PdfPage
                          doc={docs.after}
                          number={n}
                          label={`Page ${n}, corrigée`}
                          className="absolute inset-0 h-full w-full"
                          style={view === 'compare' ? { clipPath: `inset(0 0 0 ${cut}%)` } : undefined}
                        />
                      ) : null}
                      {view === 'compare' ? <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-brand-600" style={{ left: `${cut}%` }} /> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default CorrectedCopy;
