import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * Instruments toujours atteignables (ticket .scratch/dezoom, décision 4) :
 * - un bouton Retirer sorti de la partie visible est remplacé par une copie
 *   collée au bord visible de l'écran ;
 * - un instrument dont le point d'ancrage est hors de l'écran est signalé par
 *   une pastille « Ramener / Retirer ».
 * La partie visible est l'intersection de la page, de la zone d'affichage
 * (`[data-reach-bounds]`, barres du haut exclues) et de la fenêtre.
 */

const NAMES = { ruler: 'Règle', setSquare: 'Équerre', protractor: 'Rapporteur', compass: 'Compas' };
const EDGE = 18; // distance du bouton copié au bord visible (px)

const intersect = (a, b) => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

/** Partie visible de la page, en coordonnées de la fenêtre. */
export const visibleRectOf = (viewportEl) => {
  let r = viewportEl.getBoundingClientRect();
  r = intersect(r, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
  const bounds = viewportEl.closest('[data-reach-bounds]');
  if (bounds) {
    const b = bounds.getBoundingClientRect();
    const padTop = parseFloat(getComputedStyle(bounds).paddingTop) || 0;
    r = intersect(r, { left: b.left, top: b.top + padTop, right: b.right, bottom: b.bottom });
  }
  return r;
};

const inside = (r, v) => r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom;
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), Math.max(lo, hi));

const InstrumentReach = ({ viewportRef, layerRef, instruments, scale, onChange }) => {
  const [state, setState] = useState({ proxies: [], away: [], visible: null });
  const keyRef = useRef('');
  const live = useRef({ instruments, scale });
  live.current = { instruments, scale };

  useEffect(() => {
    let raf = 0;
    const hidden = new Set();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const vp = viewportRef.current;
      const layer = layerRef.current;
      if (!vp || !layer) return;
      const v = visibleRectOf(vp);
      const proxies = [];
      const away = [];
      if (v.right - v.left > 2 * EDGE && v.bottom - v.top > 2 * EDGE) {
        const lr = layer.getBoundingClientRect();
        const { instruments: list, scale: s } = live.current;
        list.forEach((inst) => {
          const ax = lr.left + inst.x * s;
          const ay = lr.top + inst.y * s;
          if (ax < v.left || ax > v.right || ay < v.top || ay > v.bottom) {
            away.push(inst.id);
          }
          const btn = vp.querySelector(`[data-remove-for="${inst.id}"]`);
          if (!btn) return;
          const b = btn.getBoundingClientRect();
          if (b.width === 0 && b.height === 0) return;
          const out = !inside(b, v);
          if (out) {
            const cx = (b.left + b.right) / 2;
            const cy = (b.top + b.bottom) / 2;
            proxies.push({
              id: inst.id,
              x: Math.round(clamp(cx, v.left + EDGE, v.right - EDGE)),
              y: Math.round(clamp(cy, v.top + EDGE, v.bottom - EDGE)),
            });
          }
          // Le vrai bouton, à moitié coupé, laisse la place à sa copie.
          btn.style.visibility = out ? 'hidden' : '';
          if (out) hidden.add(btn);
          else hidden.delete(btn);
        });
      }
      const visible = { left: v.left, right: v.right, top: v.top, bottom: v.bottom };
      const key = JSON.stringify([proxies, away, Math.round(v.left), Math.round(v.right), Math.round(v.bottom)]);
      if (key !== keyRef.current) {
        keyRef.current = key;
        setState({ proxies, away, visible });
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      hidden.forEach((btn) => {
        btn.style.visibility = '';
      });
    };
  }, [viewportRef, layerRef]);

  const remove = (id) => onChange(instruments.filter((i) => i.id !== id));
  /** Ramène l'instrument au centre de la partie visible. */
  const bringBack = (id) => {
    const layer = layerRef.current;
    const v = state.visible;
    if (!layer || !v) return;
    const lr = layer.getBoundingClientRect();
    const x = ((v.left + v.right) / 2 - lr.left) / scale;
    const y = ((v.top + v.bottom) / 2 - lr.top) / scale;
    onChange(instruments.map((i) => (i.id === id ? { ...i, x: Math.round(x), y: Math.round(y) } : i)));
  };

  const awayList = instruments.filter((i) => state.away.includes(i.id));
  if (!state.proxies.length && !awayList.length) return null;

  return createPortal(
    <>
      {state.proxies
        .filter((p) => !state.away.includes(p.id))
        .map((p) => (
          <button
            key={p.id}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              remove(p.id);
            }}
            className="fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 p-1 text-white shadow"
            style={{ left: p.x, top: p.y }}
            aria-label={`Retirer : ${NAMES[instruments.find((i) => i.id === p.id)?.type] || 'instrument'}`}
          >
            <X className="h-3 w-3" />
          </button>
        ))}
      {awayList.length && state.visible ? (
        <div
          className="fixed z-50 flex -translate-x-1/2 flex-col items-center gap-2"
          style={{ left: (state.visible.left + state.visible.right) / 2, bottom: window.innerHeight - state.visible.bottom + 72 }}
        >
          {awayList.map((inst) => (
            <div
              key={inst.id}
              className="flex h-9 items-center gap-1 rounded-full bg-black/75 pl-4 pr-1 type-footnote font-semibold text-white shadow-lg backdrop-blur-md"
              role="status"
            >
              <span className="mr-1">{NAMES[inst.type] || 'Instrument'} hors de l'écran</span>
              <button
                type="button"
                className="h-7 rounded-full bg-white/15 px-3 hover:bg-white/25"
                onClick={() => bringBack(inst.id)}
              >
                Ramener
              </button>
              <button
                type="button"
                className="h-7 rounded-full bg-red-500 px-3 hover:bg-red-600"
                onClick={() => remove(inst.id)}
              >
                Retirer
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </>,
    document.body
  );
};

export default InstrumentReach;
