import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useSplit } from '../../context/SplitContext';
import { DEFAULT_PROPORTION, MAX_PROPORTION, MIN_PROPORTION } from '../../lib/split/splitPrefs';
import SplitReader from './SplitReader';
import PipWindow from './PipWindow';

/** Tablette en paysage (et écrans larges) : écran divisé. Sinon : fenêtre flottante. */
export const SPLIT_QUERY = '(min-width: 900px) and (orientation: landscape)';

/** Séparateur déplaçable entre le document et le cahier (25 % à 75 %, double toucher : 40/60). */
const Divider = ({ rootRef, topInset }) => {
  const { proportion, swapped, setProportion } = useSplit();
  const dragging = useRef(false);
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
    setProportion(swapped ? 1 - x : x);
  };
  const end = () => {
    dragging.current = false;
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
      aria-label="Séparateur : glisser pour redimensionner, double toucher pour revenir à 40 / 60"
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

/**
 * Enveloppe de la zone de travail de l'éditeur. Sans document, elle ne change rien. Avec un
 * document : volet + séparateur en paysage, fenêtre flottante sinon, plein écran à la demande.
 * Le cahier (enfant) garde la même place dans l'arbre : il n'est jamais recréé ni modifié.
 */
const SplitLayout = ({ topInset = 0, children }) => {
  const { reference, fullscreen, setFullscreen, proportion, swapped } = useSplit();
  const wide = useMediaQuery(SPLIT_QUERY);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!fullscreen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setFullscreen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, setFullscreen]);

  const pane = Boolean(reference) && wide && !fullscreen;

  return (
    <div ref={rootRef} className="relative flex min-h-0 min-w-0 flex-1" data-split-root data-split-mode={reference ? (wide ? 'split' : 'pip') : 'off'}>
      {pane ? (
        <div
          data-split-pane
          className="flex min-h-0 shrink-0 grow-0 flex-col"
          style={{ order: swapped ? 2 : 0, flexBasis: `${proportion * 100}%`, width: `${proportion * 100}%`, paddingTop: topInset }}
        >
          <SplitReader variant="pane" />
        </div>
      ) : null}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" style={{ order: swapped ? 0 : 2 }}>
        {children}
      </div>
      {pane ? <Divider rootRef={rootRef} topInset={topInset} /> : null}
      {reference && !wide && !fullscreen ? <PipWindow /> : null}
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
