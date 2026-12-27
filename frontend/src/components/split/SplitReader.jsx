import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCw, Rows3, Square, X, PanelRightClose } from 'lucide-react';
import ActionButton from '../ui/action-button';
import SourceLink from '../bibliotheque/SourceLink';
import { dragToScroll } from '../../lib/penScroll';
import { cn } from '@/lib/utils';
import { PAGE_H, PAGE_W } from '../../lib/pageDimensions';
import { useSplit } from '../../context/SplitContext';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/split/splitPrefs';

const GAP = 12;

/** Petit bouton de la barre du lecteur (36 px : le lecteur est étroit). */
export const ReaderButton = ({ icon: Ico, label, onClick, active = false, disabled = false, className }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={active || undefined}
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'inline-flex h-9 w-9 shrink-0 select-none items-center justify-center rounded-lg outline-none transition-colors',
      'focus-visible:ring-2 focus-visible:ring-brand-500 disabled:pointer-events-none disabled:opacity-35',
      active ? 'bg-brand-500/15 text-brand-600 dark:text-brand-300' : 'text-ui-label/85 active:bg-ui-fill/20',
      className
    )}
  >
    <Ico size={18} aria-hidden="true" />
  </button>
);

/**
 * Corps du lecteur : le document défile et zoome seul. Le doigt fait défiler, le zoom se règle
 * avec les boutons, le pincement ou Ctrl + molette. Le cahier n'est jamais touché d'ici.
 */
const ReaderBody = () => {
  const { reference, page, setPage, zoom, setZoom, mode, rotation } = useSplit();
  const scrollRef = useRef(null);
  const pageEls = useRef([]);
  const ignoreScrollUntil = useRef(0);
  const [width, setWidth] = useState(0);
  const latest = useRef({ page, zoom });
  latest.current = { page, zoom };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const update = () => setWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pageW = Math.max(60, (width - 16) * zoom);
  const turned = rotation % 180 !== 0;
  const pageH = pageW * (turned ? PAGE_W / PAGE_H : PAGE_H / PAGE_W);
  const total = reference.pages.length;

  const scrollToPage = useCallback((i) => {
    const el = scrollRef.current;
    if (!el) return;
    ignoreScrollUntil.current = performance.now() + 150;
    el.scrollTop = Math.max(0, i * (pageH + GAP));
  }, [pageH]);

  // Retour à la page lue : à l'ouverture, au changement de mode, de taille ou de zoom.
  useEffect(() => {
    if (!width) return;
    if (mode === 'continuous') scrollToPage(latest.current.page);
    else if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [mode, width, zoom, scrollToPage]);

  // Page suivante / précédente (boutons) : on défile jusqu'à elle.
  const lastPageSeen = useRef(page);
  useEffect(() => {
    if (mode === 'continuous' && lastPageSeen.current !== page) {
      const el = scrollRef.current;
      const visible = Math.floor((el.scrollTop + el.clientHeight / 3) / (pageH + GAP));
      if (visible !== page) scrollToPage(page);
    }
    if (mode === 'single' && scrollRef.current) scrollRef.current.scrollTop = 0;
    lastPageSeen.current = page;
  }, [page, mode, pageH, scrollToPage]);

  const onScroll = () => {
    if (mode !== 'continuous' || performance.now() < ignoreScrollUntil.current) return;
    const el = scrollRef.current;
    const idx = Math.min(total - 1, Math.max(0, Math.floor((el.scrollTop + el.clientHeight / 3) / (pageH + GAP))));
    if (idx !== latest.current.page) setPage(idx);
  };

  // Le stylet fait défiler comme le doigt.
  useEffect(() => dragToScroll(scrollRef.current), []);

  // Pincement à deux doigts et Ctrl + molette : zoom du document seulement.
  useEffect(() => {
    const el = scrollRef.current;
    let d0 = 0;
    let z0 = 1;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e) => {
      if (e.touches.length === 2) {
        d0 = dist(e.touches);
        z0 = latest.current.zoom;
      }
    };
    const move = (e) => {
      if (e.touches.length === 2 && d0) {
        e.preventDefault();
        setZoom((z0 * dist(e.touches)) / d0);
      }
    };
    const end = (e) => {
      if (e.touches.length < 2) d0 = 0;
    };
    const wheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom(latest.current.zoom * Math.exp(-e.deltaY * 0.01));
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('wheel', wheel);
    };
  }, [setZoom]);

  const shown = mode === 'single' ? [page] : reference.pages.map((_, i) => i);

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      data-split-scroll
      aria-label={`Document : ${reference.doc.titre}`}
      // Doigt ou stylet : on fait défiler ce document, jamais le cahier.
      className="relative min-h-0 flex-1 select-none overflow-auto overscroll-contain bg-slate-300/70 py-2 dark:bg-chrome-900"
      style={{ touchAction: 'pan-x pan-y' }}
    >
      <div className="mx-auto flex flex-col items-center" style={{ gap: GAP, width: Math.max(pageW + 16, width) }}>
        {shown.map((i) =>
          reference.pages[i] ? (
            <div
              key={i}
              ref={(n) => {
                pageEls.current[i] = n;
              }}
              data-split-page={i}
              data-split-rotation={rotation}
              className="relative shrink-0 overflow-hidden bg-white shadow-[0_1px_4px_rgb(0_0_0/0.3)]"
              style={{ width: pageW, height: pageH }}
            >
              <img
                src={reference.pages[i]}
                alt={`Page ${i + 1} sur ${total}`}
                draggable={false}
                decoding="async"
                className="absolute left-1/2 top-1/2 max-w-none"
                style={{ width: turned ? pageH : pageW, height: turned ? pageW : pageH, transform: `translate(-50%, -50%) rotate(${rotation}deg)` }}
              />
            </div>
          ) : (
            // Page pas encore dessinée (second cahier) : blanc en attendant.
            <div
              key={i}
              ref={(n) => {
                pageEls.current[i] = n;
              }}
              role="img"
              aria-label={`Page ${i + 1} sur ${total}, en cours de préparation`}
              data-split-page={i}
              data-split-page-pending=""
              className="block shrink-0 bg-white shadow-[0_1px_4px_rgb(0_0_0/0.3)]"
              style={{ width: pageW, height: pageH }}
            />
          )
        )}
      </div>
    </div>
  );
};

/** Vidéo : lecteur officiel intégré (YouTube, Vimeo) ou lecteur du navigateur pour un fichier local. */
const VideoBody = ({ video, title }) => (
  <div className="flex min-h-0 flex-1 items-center justify-center bg-black" data-split-video>
    {video.objectUrl ? (
      <video src={video.objectUrl} controls playsInline preload="metadata" aria-label={title} className="max-h-full w-full" />
    ) : (
      <iframe
        title={title}
        src={video.embedUrl}
        className="aspect-video w-full max-h-full border-0"
        allow="accelerometer; autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
      />
    )}
  </div>
);

/**
 * Lecteur du document de référence, dans sa fenêtre flottante.
 * `headerProps` : la poignée de déplacement.
 */
const SplitReader = ({ headerProps }) => {
  const { retryReference, reference, page, setPage, zoom, setZoom, mode, setMode, rotate, closeReference, setTucked } = useSplit();
  if (!reference) return null;
  const video = reference.video;
  const total = reference.pages.length;
  const step = (d) => setZoom(Math.round((zoom + d) * 100) / 100);

  return (
    <section
      aria-label="Document de référence"
      data-split-reader="floating"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-ui-surface text-ui-label"
    >
      <header
        {...headerProps}
        className={cn('flex h-10 shrink-0 items-center gap-0.5 border-b border-ui-separator/60 pl-3 pr-1', headerProps && 'cursor-grab touch-none active:cursor-grabbing')}
      >
        <p className="min-w-0 flex-1 truncate type-footnote font-semibold" title={reference.doc.titre}>
          {reference.doc.titre}
        </p>
        {reference.doc.kind === 'notebook' || reference.doc.kind === 'subject' ? (
          <span className="shrink-0 rounded-md bg-ui-fill/20 px-1.5 py-0.5 type-caption text-ui-label-2" data-split-readonly>
            Lecture seule
          </span>
        ) : null}
        <ReaderButton icon={PanelRightClose} label="Ranger sur le côté" onClick={() => setTucked(true)} />
        <ReaderButton icon={X} label="Fermer le document" onClick={closeReference} />
      </header>

      {video ? null : (
      <div className="flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-ui-separator/60 px-1 scroll-row">
        <ReaderButton icon={ChevronLeft} label="Page précédente" disabled={page <= 0} onClick={() => setPage(page - 1)} />
        <span className="min-w-[3.25rem] text-center type-caption tabular-nums" aria-live="polite" data-split-page-indicator>
          {page + 1} / {total}
        </span>
        <ReaderButton icon={ChevronRight} label="Page suivante" disabled={page >= total - 1} onClick={() => setPage(page + 1)} />
        <span className="mx-1 h-5 w-px shrink-0 bg-ui-separator/60" aria-hidden="true" />
        <ReaderButton
          icon={mode === 'continuous' ? Rows3 : Square}
          label={mode === 'continuous' ? 'Lecture continue (toucher pour page par page)' : 'Page par page (toucher pour lecture continue)'}
          onClick={() => setMode(mode === 'continuous' ? 'single' : 'continuous')}
        />
        <ReaderButton icon={Minus} label="Zoom arrière" disabled={zoom <= MIN_ZOOM} onClick={() => step(-0.25)} />
        <button
          type="button"
          aria-label="Ajuster le zoom à la largeur"
          onClick={() => setZoom(1)}
          className="h-9 min-w-[3rem] shrink-0 rounded-lg px-1 type-caption tabular-nums outline-none active:bg-ui-fill/20 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          {Math.round(zoom * 100)} %
        </button>
        <ReaderButton icon={Plus} label="Zoom avant" disabled={zoom >= MAX_ZOOM} onClick={() => step(0.25)} />
        <ReaderButton icon={RotateCw} label="Faire tourner" onClick={rotate} />
      </div>
      )}

      {video ? (
        <VideoBody video={video} title={reference.doc.titre} />
      ) : reference.failed ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
          <p className="type-body">Ce document n’est plus sur cet appareil. Vérifie ta connexion, puis réessaie.</p>
          <ActionButton variant="primary" onClick={retryReference}>Réessayer</ActionButton>
        </div>
      ) : (
        <ReaderBody />
      )}
      <SourceLink doc={reference.doc} className="shrink-0 self-start px-3 pr-12 type-caption">Source d’origine</SourceLink>
    </section>
  );
};

export default SplitReader;
