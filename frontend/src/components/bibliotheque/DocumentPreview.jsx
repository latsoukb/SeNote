import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import IconButton from '../ui/icon-button';
import { openPreview, PREVIEW_PAGES } from '../../lib/bibliotheque/preview';

const HEIGHT = 320;

/** La première page sur la fiche, et quelques pages à feuilleter avant d'ouvrir ou de télécharger. */
const DocumentPreview = ({ doc }) => {
  const canvasRef = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [page, setPage] = useState(1);
  const [state, setState] = useState('loading'); // loading | ready | error
  const swipe = useRef(null);

  useEffect(() => {
    let task = null;
    let alive = true;
    setPdf(null);
    setPage(1);
    setState('loading');
    openPreview(doc)
      .then((t) => {
        task = t;
        if (!alive) {
          t.destroy();
          return null;
        }
        return t.promise;
      })
      .then((loaded) => alive && loaded && setPdf(loaded))
      .catch(() => alive && setState('error'));
    return () => {
      alive = false;
      task?.destroy();
    };
  }, [doc]);

  useEffect(() => {
    if (!pdf) return undefined;
    let alive = true;
    let render = null;
    setState('loading');
    pdf
      .getPage(page)
      .then((p) => {
        const canvas = canvasRef.current;
        if (!alive || !canvas) return null;
        const size = p.getViewport({ scale: 1 });
        const scale = HEIGHT / size.height;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = p.getViewport({ scale: scale * ratio });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = `${Math.ceil(viewport.width / ratio)}px`;
        render = p.render({ canvasContext: canvas.getContext('2d'), canvas, viewport });
        return render.promise.then(() => alive && setState('ready'));
      })
      .catch((e) => alive && e?.name !== 'RenderingCancelledException' && setState('error'));
    return () => {
      alive = false;
      render?.cancel();
    };
  }, [pdf, page]);

  const last = Math.min(pdf?.numPages || 1, PREVIEW_PAGES);
  const go = (n) => setPage(Math.min(last, Math.max(1, n)));

  return (
    <figure className="mb-4" data-preview={state}>
      <div
        className="relative flex justify-center overflow-hidden rounded-2xl bg-ui-fill/10 py-2"
        style={{ minHeight: HEIGHT + 16, touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          swipe.current = { id: e.pointerId, x: e.clientX };
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (s?.id === e.pointerId && Math.abs(e.clientX - s.x) > 40) go(page + (e.clientX < s.x ? 1 : -1));
        }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Aperçu, page ${page}`}
          className="max-w-full self-start bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.2)]"
          style={{ visibility: state === 'error' ? 'hidden' : 'visible', height: 'auto' }}
        />
        {state !== 'ready' ? (
          <p role="status" className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-4 text-center type-footnote text-ui-label-2">
            {state === 'error' ? 'Aperçu indisponible. « Ouvrir » lit le document entier.' : 'Aperçu…'}
          </p>
        ) : null}
      </div>
      {pdf && last > 1 ? (
        <figcaption className="mt-1 flex items-center justify-center gap-2">
          <IconButton icon={ChevronLeft} label="Page précédente" disabled={page <= 1} onClick={() => go(page - 1)} />
          <span className="min-w-28 text-center type-footnote tabular-nums text-ui-label-2">
            Page {page} sur {pdf.numPages}
          </span>
          <IconButton icon={ChevronRight} label="Page suivante" disabled={page >= last} onClick={() => go(page + 1)} />
        </figcaption>
      ) : null}
      {pdf && pdf.numPages > PREVIEW_PAGES && page === last ? (
        <p className="text-center type-caption text-ui-label-2">La suite : « Ouvrir ».</p>
      ) : null}
    </figure>
  );
};

export default DocumentPreview;
