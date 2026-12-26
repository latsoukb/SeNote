import React, { useEffect, useRef, useState } from 'react';
import { useSplit } from '../../context/SplitContext';
import { clampFloat, defaultFloat, resizeFromCorner, resizeFromLeft, resizeFromTop } from '../../lib/split/geometry';
import SplitReader from './SplitReader';
import { capture } from '../../lib/pointer';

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
 * Le document, en fenêtre flottante. On la déplace par son en-tête ; on la redimensionne par le haut,
 * par le bord gauche ou par le coin bas droit. Doigt, stylet et souris font pareil.
 * La page lue vit dans le contexte : elle ne se perd pas.
 */
const FloatWindow = ({ vp }) => {
  const { reference, float: stored, floatAt } = useSplit();
  const base = clampFloat(stored || defaultFloat(vp.w, vp.h), vp.w, vp.h);
  const [live, setLive] = useState(null); // rectangle pendant un geste
  const gesture = useRef(null);
  if (!reference) return null;
  const rect = live || base;

  // Les quatre gestes se suivent pareil ; seul change le rectangle qu'ils calculent. Le dernier
  // rectangle est gardé avec le geste : au lever, rien n'est perdu même si l'écran n'a pas suivi.
  const handle = (compute) => ({
    onPointerDown: (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      capture(e.currentTarget, e.pointerId);
      gesture.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, r: base, last: null };
    },
    onPointerMove: (e) => {
      const g = gesture.current;
      if (g?.id !== e.pointerId) return;
      g.last = compute(g.r, e.clientX - g.sx, e.clientY - g.sy);
      setLive(g.last);
    },
    onPointerUp: (e) => {
      const g = gesture.current;
      if (g?.id !== e.pointerId) return;
      gesture.current = null;
      setLive(null);
      if (g.last) floatAt(g.last);
    },
    onPointerCancel: () => {
      gesture.current = null;
      setLive(null);
    },
  });

  const headerProps = handle((r, dx, dy) => clampFloat({ ...r, x: r.x + dx, y: r.y + dy }, vp.w, vp.h));
  const topProps = handle((r, dx, dy) => resizeFromTop(r, dy, vp.h));
  const leftProps = handle((r, dx) => resizeFromLeft(r, dx, vp.w));
  const cornerProps = handle((r, dx, dy) => resizeFromCorner(r, dx, dy, vp.w, vp.h));

  return (
    <div
      data-split-float
      role="dialog"
      aria-label="Document en fenêtre flottante"
      className="fixed z-[45] overflow-hidden rounded-2xl bg-ui-surface shadow-[0_8px_30px_rgb(0_0_0/0.35),0_0_0_0.5px_rgb(0_0_0/0.2)]"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      <SplitReader headerProps={headerProps} />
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
      <div
        {...cornerProps}
        role="separator"
        aria-label="Redimensionner par le coin"
        data-split-resize="corner"
        className="absolute bottom-0 right-0 z-10 flex h-11 w-11 cursor-nwse-resize touch-none items-end justify-end p-1.5"
      >
        <span aria-hidden="true" className="h-4 w-4 rounded-br-lg border-b-[3px] border-r-[3px] border-ui-label-2/70" />
      </div>
    </div>
  );
};

export default FloatWindow;
