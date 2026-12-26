import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, X } from 'lucide-react';
import IconButton from '../ui/icon-button';
import SourceLink from './SourceLink';
import { dragToScroll } from '../../lib/penScroll';
import { getDocumentBuffer } from '../../lib/bibliotheque/files';
import { userMessage } from '../../lib/userMessage';

/** Une page, dessinée quand elle approche de l'écran. */
const Page = ({ pdf, number, width }) => {
  const box = useRef(null);
  const canvas = useRef(null);
  const [near, setNear] = useState(number <= 2);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    if (near || !box.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return undefined;
    }
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: '600px' });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near || !width) return undefined;
    let task;
    let alive = true;
    pdf.getPage(number).then((page) => {
      if (!alive || !canvas.current) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      // Net sur les écrans denses, sans dépasser ce qu'une tablette sait dessiner.
      const scale = Math.min(2400, width * Math.min(2, window.devicePixelRatio || 1)) / base.width;
      const viewport = page.getViewport({ scale });
      canvas.current.width = Math.round(viewport.width);
      canvas.current.height = Math.round(viewport.height);
      task = page.render({ canvasContext: canvas.current.getContext('2d'), viewport });
      task.promise.catch(() => {});
    });
    return () => {
      alive = false;
      task?.cancel();
    };
  }, [near, pdf, number, width]);

  return (
    <div ref={box} data-page={number} className="mx-auto mb-3 bg-white shadow-[0_1px_4px_rgb(0_0_0/0.25)]" style={{ width, height: width * ratio }}>
      <canvas ref={canvas} role="img" aria-label={`Page ${number}`} className="h-full w-full" />
    </div>
  );
};

/** Lecture d'un document dans l'application, hors ligne compris. Défilement au doigt comme au stylet. */
const PdfViewer = ({ doc, onClose, onKept }) => {
  const [pdf, setPdf] = useState(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const scroller = useRef(null);
  useEffect(() => dragToScroll(scroller.current), []);

  useEffect(() => {
    let alive = true;
    let task;
    (async () => {
      try {
        const buffer = await getDocumentBuffer(doc, (p) => alive && setProgress(p));
        onKept?.();
        const pdfjs = await import('../../lib/pdfjs');
        task = pdfjs.getDocument({ data: buffer });
        const loaded = await task.promise;
        if (alive) setPdf(loaded);
      } catch (e) {
        if (alive) setError(userMessage(e, 'Ce document n’a pas pu être ouvert.'));
      }
    })();
    return () => {
      alive = false;
      task?.destroy?.();
    };
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const measure = () => setWidth(Math.min(900, (scroller.current?.clientWidth || window.innerWidth) - 24));
    measure();
    window.addEventListener('resize', measure);
    const key = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={doc.titre} className="pointer-events-auto fixed inset-0 z-[80] flex flex-col bg-ui-canvas text-ui-label">
      <header className="flex shrink-0 items-center gap-1 border-b border-ui-separator/70 px-2 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <IconButton icon={X} label="Fermer le document" onClick={onClose} />
        <h2 className="min-w-0 flex-1 truncate type-headline">{doc.titre}</h2>
        <IconButton icon={Minus} label="Réduire" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.5))} />
        <IconButton icon={Plus} label="Agrandir" disabled={zoom >= 3} onClick={() => setZoom((z) => Math.min(3, z + 0.5))} />
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto overscroll-contain px-3 py-3">
        {error ? (
          <p role="alert" className="mx-auto max-w-md text-center type-body">{error}</p>
        ) : !pdf ? (
          <p role="status" className="text-center type-callout text-ui-label-2">Ouverture… {Math.round(progress * 100)} %</p>
        ) : (
          <div style={{ width: width * zoom }} className="mx-auto">
            {Array.from({ length: pdf.numPages }, (_, i) => (
              <Page key={i + 1} pdf={pdf} number={i + 1} width={width * zoom} />
            ))}
          </div>
        )}
      </div>
      {doc.lien ? (
        <footer className="shrink-0 border-t border-ui-separator/70 px-3 pb-[env(safe-area-inset-bottom)] text-center">
          <SourceLink doc={doc} className="type-footnote">Source : {doc.source}</SourceLink>
        </footer>
      ) : null}
    </div>,
    document.body
  );
};

export default PdfViewer;
