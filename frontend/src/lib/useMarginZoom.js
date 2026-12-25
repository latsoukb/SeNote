import { useEffect, useRef } from 'react';
import { pinchDistance, wheelZoomFactor } from './zoomRange';
import { isPenBusy } from './pointerInput';

const onPage = (target) => Boolean(target?.closest?.('[data-page-viewport]'));

/**
 * Zoom depuis les marges (fond neutre autour des pages) : pincement à deux
 * doigts et Ctrl + molette. Sur une page, c'est PageSheet qui gère le geste.
 */
export const useMarginZoom = (ref, { zoom, minZoom, maxZoom, onZoom, enabled = true }) => {
  const live = useRef(null);
  live.current = { zoom, minZoom, maxZoom, onZoom, enabled };

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const clampZoom = (z) => Math.min(live.current.maxZoom, Math.max(live.current.minZoom, z));
    let pinch = null;

    const start = (e) => {
      if (!live.current.enabled || isPenBusy()) return;
      if (e.touches.length === 2 && !onPage(e.changedTouches[0]?.target)) {
        pinch = { dist: Math.max(1, pinchDistance(e.touches)), zoom: live.current.zoom };
      } else if (e.touches.length !== 2) {
        pinch = null;
      }
    };
    const move = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      live.current.onZoom(clampZoom((pinch.zoom * pinchDistance(e.touches)) / pinch.dist));
    };
    const end = (e) => {
      if (e.touches.length < 2) pinch = null;
    };
    const wheel = (e) => {
      // La page active gère son Ctrl + molette (et arrête l'événement) ; ici : marges et autres pages.
      if (!live.current.enabled || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      live.current.onZoom(clampZoom(live.current.zoom * wheelZoomFactor(e)));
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
  }, [ref]);
};

/**
 * Double tap du doigt (deux taps courts, proches) : `onDoubleTap`.
 * Ignoré sur un instrument, un bouton ou un champ ; sur une page, seulement si
 * le doigt n'écrit pas (`fingerOnPage`).
 */
export const useDoubleTap = (ref, { onDoubleTap, fingerOnPage = true }) => {
  const live = useRef(null);
  live.current = { onDoubleTap, fingerOnPage };

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const down = new Map();
    let lastTap = null;

    const ignored = (t) =>
      Boolean(t?.closest?.('[data-instrument], [data-lasso-box], button, input, textarea, select, [contenteditable="true"]')) ||
      (!live.current.fingerOnPage && onPage(t));

    const onDown = (e) => {
      if (e.pointerType !== 'touch' || isPenBusy()) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp, solo: down.size === 0 });
      if (down.size > 1) {
        down.forEach((d) => {
          d.solo = false;
        });
        lastTap = null;
      }
    };
    const onUp = (e) => {
      const d = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (!d || e.pointerType !== 'touch') return;
      const tap = d.solo && e.timeStamp - d.t < 250 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10;
      if (!tap || ignored(e.target)) {
        lastTap = null;
        return;
      }
      if (lastTap && e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        lastTap = null;
        live.current.onDoubleTap(e.clientX, e.clientY);
        return;
      }
      lastTap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const onCancel = (e) => {
      down.delete(e.pointerId);
      lastTap = null;
    };
    el.addEventListener('pointerdown', onDown, true);
    el.addEventListener('pointerup', onUp, true);
    el.addEventListener('pointercancel', onCancel, true);
    return () => {
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('pointerup', onUp, true);
      el.removeEventListener('pointercancel', onCancel, true);
    };
  }, [ref]);
};
