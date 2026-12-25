import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelLeftClose, PanelRightClose } from 'lucide-react';
import { useSplit } from '../../context/SplitContext';
import { DEFAULT_PROPORTION, MAX_PROPORTION, MIN_PROPORTION } from '../../lib/split/splitPrefs';
import { detachedFloat, dividerCollapses, edgeAt } from '../../lib/split/geometry';
import SplitReader, { ReaderButton } from './SplitReader';
import FloatWindow, { useViewport } from './FloatWindow';

/** Séparateur entre le document et le cahier : glisser pour redimensionner, le tirer jusqu'au bord pour ranger. */
const Divider = ({ rootRef, topInset }) => {
  const { proportion, swapped, setProportion, hidePane } = useSplit();
  const dragging = useRef(false);
  const lastFrac = useRef(DEFAULT_PROPORTION);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  const onPointerDown = (e) => {
    e.preventDefault();
    const now = performance.now();
    const prev = lastTap.current;
    if (now - prev.t < 350 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30) {
      lastTap.current = { t: 0, x: 0, y: 0 };
      dragging.current = false;
      setProportion(DEFAULT_PROPORTION);
      return;
    }
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
  };
  const onPointerMove = (e) => {
    if (!dragging.current) return;
    const r = rootRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    lastFrac.current = swapped ? 1 - x : x;
    setProportion(lastFrac.current);
  };
  const end = () => {
    if (!dragging.current) return;
    dragging.current = false;
    // Tiré jusqu'au bord : le document se range (languette), il reviendra à 40 % à la réouverture.
    if (dividerCollapses(lastFrac.current)) {
      setProportion(DEFAULT_PROPORTION);
      hidePane();
    }
  };
  const onKeyDown = (e) => {
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    setProportion(proportion + (swapped ? -dir : dir) * 0.05);
  };

  const edge = (swapped ? 1 - proportion : proportion) * 100;
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Séparateur : glisser pour redimensionner, tirer jusqu’au bord pour ranger, double toucher pour 40 / 60"
      aria-valuemin={Math.round(MIN_PROPORTION * 100)}
      aria-valuemax={Math.round(MAX_PROPORTION * 100)}
      aria-valuenow={Math.round(proportion * 100)}
      tabIndex={0}
      data-split-divider
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      className="group absolute bottom-0 z-20 flex w-7 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center outline-none"
      style={{ left: `${edge}%`, top: topInset }}
    >
      <span className="h-full w-[3px] bg-ui-separator transition-colors group-focus-visible:bg-brand-500 group-active:bg-brand-500" aria-hidden="true" />
      <span className="absolute h-12 w-1.5 rounded-full bg-ui-label-2/70 group-active:bg-brand-500" aria-hidden="true" />
    </div>
  );
};

/** Languette de panneau rangé, sur le bord où il se trouvait. */
const DockTab = ({ side, title, page, onOpen, topInset }) => (
  <button
    type="button"
    data-split-tab={side}
    aria-label={`Rouvrir le document « ${title} »${page ? ` (page ${page})` : ''}`}
    onClick={onOpen}
    className={`absolute z-30 flex h-28 w-10 flex-col items-center justify-center gap-1.5 bg-brand-600 text-white shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-white ${
      side === 'left' ? 'left-0 rounded-r-2xl' : 'right-0 rounded-l-2xl'
    }`}
    style={{ top: `calc(50% + ${topInset / 2}px)`, transform: 'translateY(-50%)' }}
  >
    <PanelRightClose size={20} aria-hidden="true" className={side === 'left' ? '' : 'rotate-180'} />
    {page ? <span className="type-caption font-semibold tabular-nums">p. {page}</span> : null}
  </button>
);

/**
 * Enveloppe de la zone de travail de l'éditeur. Sans document, elle ne change rien. Avec un document :
 * - accroché (par défaut, côte à côte, sur toutes les orientations) ;
 * - flottant (fenêtre qu'on déplace, redimensionne par le haut et le bord gauche) ;
 * - rangé (languette sur un bord) ; plein écran à la demande.
 * Le cahier (enfant) garde la même place dans l'arbre : il n'est jamais recréé ni modifié.
 */
const SplitLayout = ({ topInset = 0, children }) => {
  const { reference, fullscreen, setFullscreen, proportion, swapped, view, page, dockTo, floatAt, showPane, hidePane } = useSplit();
  const vp = useViewport();
  const rootRef = useRef(null);
  const paneRef = useRef(null);
  const headerGesture = useRef(null);
  const [drag, setDrag] = useState(null); // { x, y, grab } pendant qu'on sort l'en-tête du volet

  useEffect(() => {
    if (!fullscreen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setFullscreen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, setFullscreen]);

  const docked = Boolean(reference) && view === 'docked' && !fullscreen;
  const floating = Boolean(reference) && view === 'floating' && !fullscreen;
  const tabbed = Boolean(reference) && view === 'tab' && !fullscreen;
  const sideOfPane = swapped ? 'right' : 'left';

  // Glisser l'en-tête du volet : hors du volet, il devient une fenêtre ; sur un bord, il se range là.
  const headerProps = {
    onPointerDown: (e) => {
      if (e.target.closest('button')) return;
      const r = e.currentTarget.getBoundingClientRect();
      e.currentTarget.setPointerCapture(e.pointerId);
      headerGesture.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, grab: { x: e.clientX - r.left, y: e.clientY - r.top }, moved: false };
    },
    onPointerMove: (e) => {
      const g = headerGesture.current;
      if (!g) return;
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 12) return;
      g.moved = true;
      setDrag({ x: e.clientX, y: e.clientY, grab: g.grab });
    },
    onPointerUp: (e) => {
      const g = headerGesture.current;
      headerGesture.current = null;
      setDrag(null);
      if (!g?.moved) return;
      const pane = paneRef.current?.getBoundingClientRect();
      const side = edgeAt(e.clientX, vp.w);
      if (side) dockTo(side);
      else if (pane && (e.clientX < pane.left || e.clientX > pane.right)) {
        floatAt(detachedFloat({ x: e.clientX, y: e.clientY }, g.grab, vp.w, vp.h));
      }
    },
    onPointerCancel: () => {
      headerGesture.current = null;
      setDrag(null);
    },
  };

  return (
    <div ref={rootRef} className="relative flex min-h-0 min-w-0 flex-1" data-split-root data-split-mode={reference ? view : 'off'}>
      {docked ? (
        <div
          ref={paneRef}
          data-split-pane
          className="flex min-h-0 shrink-0 grow-0 flex-col"
          style={{ order: swapped ? 2 : 0, flexBasis: `${proportion * 100}%`, width: `${proportion * 100}%`, paddingTop: topInset }}
        >
          <SplitReader
            variant="pane"
            headerProps={headerProps}
            extraButtons={
              <ReaderButton
                icon={swapped ? PanelLeftClose : PanelRightClose}
                label="Ranger le document sur le bord"
                onClick={hidePane}
              />
            }
          />
        </div>
      ) : null}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" style={{ order: swapped ? 0 : 2 }}>
        {children}
      </div>
      {docked ? <Divider rootRef={rootRef} topInset={topInset} /> : null}
      {tabbed ? <DockTab side={sideOfPane} title={reference.doc.titre} page={reference.video ? null : page + 1} onOpen={showPane} topInset={topInset} /> : null}
      {floating ? <FloatWindow vp={vp} /> : null}
      {drag && reference ? (
        <div
          aria-hidden="true"
          data-split-drag-ghost
          className="pointer-events-none fixed z-[46] h-16 w-64 rounded-2xl border-2 border-brand-500 bg-brand-500/15"
          style={{ left: drag.x - drag.grab.x, top: drag.y - drag.grab.y }}
        />
      ) : null}
      {reference && fullscreen
        ? createPortal(
            <div className="fixed inset-0 z-[55] bg-ui-canvas" data-split-fullscreen>
              <SplitReader variant="full" />
            </div>,
            document.body
          )
        : null}
    </div>
  );
};

export default SplitLayout;
