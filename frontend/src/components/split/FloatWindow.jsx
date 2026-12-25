import React, { useEffect, useRef, useState } from 'react';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useSplit } from '../../context/SplitContext';
import { clampFloat, defaultFloat, resizeFromLeft, resizeFromTop, settleFloat } from '../../lib/split/geometry';
import SplitReader, { ReaderButton } from './SplitReader';

/** Taille de l'écran, mise à jour à la rotation. */
export const useViewport = () => {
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
 * Document en fenêtre flottante (quand on l'a sorti du volet). On la déplace par son en-tête ;
 * on la redimensionne par le haut et par le bord gauche ; lâchée contre un bord, elle se range.
 * La page lue vit dans le contexte : elle ne se perd pas.
 */
const FloatWindow = ({ vp }) => {
  const { reference, page, float: stored, floatAt, dockTo } = useSplit();
  const base = clampFloat(stored || defaultFloat(vp.w, vp.h), vp.w, vp.h);
  const [live, setLive] = useState(null); // rectangle pendant un geste
  const gesture = useRef(null);
  if (!reference) return null;
  const rect = live || base;

  const finish = (r) => {
    setLive(null);
    gesture.current = null;
    floatAt(r);
  };

  // En-tête : déplacer, ou lâcher contre un bord pour ranger.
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
      if (g?.kind !== 'move') return;
      const next = live || base;
      setLive(null);
      const s = settleFloat(next, e.clientX, vp.w, vp.h);
      if (s.view === 'docked') dockTo(s.side);
      else floatAt(s.float);
    },
    onPointerCancel: () => {
      gesture.current = null;
      setLive(null);
    },
  };

  // Poignée du haut : redimensionner la hauteur, le bas reste en place.
  const topProps = {
    onPointerDown: (e) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'top', sy: e.clientY, r: base };
    },
    onPointerMove: (e) => {
      const g = gesture.current;
      if (g?.kind !== 'top') return;
      setLive(resizeFromTop(g.r, e.clientY - g.sy, vp.h));
    },
    onPointerUp: () => {
      const g = gesture.current;
      if (g?.kind === 'top' && live) finish(live);
      else {
        gesture.current = null;
        setLive(null);
      }
    },
    onPointerCancel: () => {
      gesture.current = null;
      setLive(null);
    },
  };

  // Poignée gauche : redimensionner la largeur, le bord droit reste en place.
  const leftProps = {
    onPointerDown: (e) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'left', sx: e.clientX, r: base };
    },
    onPointerMove: (e) => {
      const g = gesture.current;
      if (g?.kind !== 'left') return;
      setLive(resizeFromLeft(g.r, e.clientX - g.sx, vp.w));
    },
    onPointerUp: () => {
      const g = gesture.current;
      if (g?.kind === 'left' && live) finish(live);
      else {
        gesture.current = null;
        setLive(null);
      }
    },
    onPointerCancel: () => {
      gesture.current = null;
      setLive(null);
    },
  };

  const nearSide = rect.x + rect.w / 2 > vp.w / 2 ? 'right' : 'left';

  return (
    <div
      data-split-float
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
            icon={nearSide === 'right' ? ChevronsRight : ChevronsLeft}
            label={nearSide === 'right' ? 'Accrocher à droite' : 'Accrocher à gauche'}
            onClick={() => dockTo(nearSide)}
          />
        }
      />
      <div
        {...topProps}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Redimensionner par le haut"
        data-split-resize="top"
        className="absolute inset-x-0 top-0 z-10 h-2 cursor-ns-resize touch-none"
      />
      <div
        {...leftProps}
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionner par le bord gauche"
        data-split-resize="left"
        className="absolute inset-y-0 left-0 z-10 w-2.5 cursor-ew-resize touch-none"
      />
    </div>
  );
};

export default FloatWindow;
