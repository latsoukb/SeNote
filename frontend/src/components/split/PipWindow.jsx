import React, { useEffect, useRef, useState } from 'react';
import { BookOpenText, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useSplit } from '../../context/SplitContext';
import { clampPip, defaultPip, MIN_PIP_H, MIN_PIP_W } from '../../lib/split/splitPrefs';
import SplitReader, { ReaderButton } from './SplitReader';

/** Distance au bord (en px) à partir de laquelle lâcher la fenêtre la range en languette. */
const DOCK_EDGE = 28;

const useViewport = () => {
  const get = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(get);
  useEffect(() => {
    const onResize = () => setVp(get());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  return vp;
};

/**
 * Portrait ou petit écran : le document passe dans une fenêtre flottante. On la déplace par sa
 * barre de titre, on la redimensionne par le coin, on la range sur le bord en languette et on
 * la rouvre d'un toucher. La page lue vit dans le contexte : elle ne se perd pas.
 */
const PipWindow = () => {
  const { reference, page, pip: stored, setPip } = useSplit();
  const vp = useViewport();
  const [live, setLive] = useState(null); // rectangle pendant un geste
  const gesture = useRef(null);

  if (!reference) return null;
  const base = clampPip(stored || defaultPip(vp.w, vp.h), vp.w, vp.h);
  const rect = live || base;

  const commit = (r) => {
    setLive(null);
    setPip({ ...r });
  };
  const dockSide = (r) => (r.x + r.w / 2 > vp.w / 2 ? 'right' : 'left');

  // ── Languette ───────────────────────────────────────────────
  if (base.dock) {
    const y = Math.min(Math.max(base.y, 8), vp.h - 120);
    return (
      <button
        type="button"
        data-split-tab={base.dock}
        aria-label={`Rouvrir le document « ${reference.doc.titre} »${reference.video ? '' : ` (page ${page + 1})`}`}
        onClick={() => setPip({ ...base, dock: null })}
        className={`fixed z-[45] flex h-28 w-10 flex-col items-center justify-center gap-1.5 bg-brand-600 text-white shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-white ${
          base.dock === 'left' ? 'left-0 rounded-r-2xl' : 'right-0 rounded-l-2xl'
        }`}
        style={{ top: y }}
      >
        <BookOpenText size={20} aria-hidden="true" />
        <span className="type-caption font-semibold tabular-nums">p. {page + 1}</span>
      </button>
    );
  }

  // ── Déplacement par la barre de titre ───────────────────────
  const headerProps = {
    onPointerDown: (e) => {
      if (e.target.closest('button')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'move', sx: e.clientX, sy: e.clientY, r: base };
    },
    onPointerMove: (e) => {
      const g = gesture.current;
      if (g?.kind !== 'move') return;
      setLive({ ...g.r, x: g.r.x + e.clientX - g.sx, y: g.r.y + e.clientY - g.sy });
    },
    onPointerUp: (e) => {
      const g = gesture.current;
      gesture.current = null;
      if (g?.kind !== 'move' || !live) return;
      // Lâchée contre le bord de l'écran (doigt au bord, ou fenêtre largement poussée dehors) :
      // rangée en languette ; sinon elle reste entière dans l'écran.
      const fingerAtEdge = e.clientX < DOCK_EDGE || e.clientX > vp.w - DOCK_EDGE;
      const pushedOut = live.x < -live.w * 0.35 || live.x + live.w > vp.w + live.w * 0.35;
      if (fingerAtEdge || pushedOut) {
        commit({ ...clampPip(live, vp.w, vp.h), dock: e.clientX < vp.w / 2 ? 'left' : 'right' });
      } else commit(clampPip(live, vp.w, vp.h));
    },
    onPointerCancel: () => {
      gesture.current = null;
      setLive(null);
    },
  };

  // ── Redimensionnement par le coin ───────────────────────────
  const resizeProps = {
    onPointerDown: (e) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'resize', sx: e.clientX, sy: e.clientY, r: base };
    },
    onPointerMove: (e) => {
      const g = gesture.current;
      if (g?.kind !== 'resize') return;
      setLive({
        ...g.r,
        w: Math.min(Math.max(MIN_PIP_W, g.r.w + e.clientX - g.sx), vp.w - g.r.x - 8),
        h: Math.min(Math.max(MIN_PIP_H, g.r.h + e.clientY - g.sy), vp.h - g.r.y - 8),
      });
    },
    onPointerUp: () => {
      const g = gesture.current;
      gesture.current = null;
      if (g?.kind === 'resize' && live) commit(clampPip(live, vp.w, vp.h));
    },
    onPointerCancel: () => {
      gesture.current = null;
      setLive(null);
    },
  };

  const side = dockSide(rect);

  return (
    <div
      data-split-pip
      role="dialog"
      aria-label="Document en fenêtre flottante"
      className="fixed z-[45] overflow-hidden rounded-2xl bg-ui-surface shadow-[0_8px_30px_rgb(0_0_0/0.35),0_0_0_0.5px_rgb(0_0_0/0.2)]"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      <SplitReader
        variant="pip"
        headerProps={headerProps}
        extraButtons={
          <ReaderButton
            icon={side === 'right' ? ChevronsRight : ChevronsLeft}
            label="Ranger sur le bord de l’écran"
            onClick={() => commit({ ...base, dock: side })}
          />
        }
      />
      <div
        {...resizeProps}
        role="separator"
        aria-label="Redimensionner la fenêtre"
        className="absolute bottom-0 right-0 z-10 flex h-9 w-9 cursor-nwse-resize touch-none items-end justify-end p-1.5"
      >
        <span className="block h-3 w-3 rounded-br-md border-b-[3px] border-r-[3px] border-ui-label-2" aria-hidden="true" />
      </div>
    </div>
  );
};

export default PipWindow;
