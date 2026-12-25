import { useEffect, useRef, useState } from 'react';
import { animate, useMotionValue, useTransform } from 'framer-motion';
import { PULL_TO_ADD, rubberband, SPRING } from '../lib/motion';

/**
 * « Tirer pour ajouter une page » sur le web (comme un tirer-pour-actualiser) :
 * arrivé en bas de la dernière page, on continue de faire monter la page au doigt
 * (ou à la molette / au pavé tactile). Un « + » apparaît et grandit jusqu'au seuil.
 * Relâché avant le seuil : tout revient en place. Après : `onAdd()`.
 * Un défilement normal ne crée jamais de page.
 *
 * Renvoie `shift` (déplacement visuel de la page, px), `progress` (0 → 1) et `armed`.
 */
export const usePullToAddPage = (scrollRef, { enabled, vertical, blocked, onAdd }) => {
  const pull = useMotionValue(0); // distance tirée au-delà du bas (px, brute)
  const [armed, setArmed] = useState(false);
  const progress = useTransform(pull, (v) => Math.min(1, v / PULL_TO_ADD.threshold));
  const shift = useTransform(pull, (v) => {
    const root = scrollRef.current;
    const size = root ? (vertical ? root.clientHeight : root.clientWidth) : 800;
    return -rubberband(v, size, PULL_TO_ADD.resistance);
  });

  const optsRef = useRef({ enabled, vertical, blocked, onAdd });
  optsRef.current = { enabled, vertical, blocked, onAdd };
  const armedRef = useRef(false);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return undefined;

    let anchor = null; // position du doigt quand le bas a été atteint
    let wheelTimer = null;
    let controls = null;
    let lastWheelAt = 0;
    let wheelStartedAtEnd = false;

    const atEnd = () => {
      const { vertical: v } = optsRef.current;
      const pos = v ? root.scrollTop : root.scrollLeft;
      const client = v ? root.clientHeight : root.clientWidth;
      const total = v ? root.scrollHeight : root.scrollWidth;
      return pos + client >= total - 2;
    };

    const setPull = (value) => {
      const v = Math.max(0, value);
      pull.set(v);
      const nowArmed = v >= PULL_TO_ADD.threshold;
      if (nowArmed !== armedRef.current) {
        armedRef.current = nowArmed;
        setArmed(nowArmed);
        // Seuil franchi : retour tactile discret, au même moment que le changement visuel.
        if (nowArmed && typeof navigator !== 'undefined') navigator.vibrate?.(10);
      }
    };

    const release = () => {
      anchor = null;
      const wasArmed = armedRef.current;
      armedRef.current = false;
      setArmed(false);
      controls?.stop();
      controls = animate(pull, 0, SPRING);
      if (wasArmed) optsRef.current.onAdd();
    };

    const active = () => {
      const o = optsRef.current;
      return o.enabled && !o.blocked;
    };

    const axis = (t) => (optsRef.current.vertical ? t.clientY : t.clientX);

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) {
        if (pull.get() > 0) release();
        anchor = null;
        return;
      }
      controls?.stop();
      anchor = null;
    };

    const onTouchMove = (e) => {
      if (!active() || e.touches.length !== 1) return;
      // Un instrument qu'on déplace (doigt ou stylet) ne tire pas la page.
      if (e.target.closest?.('[data-instrument], [data-instrument-ui], [data-compass-ui], [data-lasso-box], [data-shape-handle]')) return;
      const p = axis(e.touches[0]);
      if (anchor === null) {
        if (!atEnd()) return;
        anchor = p; // le bas est atteint : on mesure le tirage à partir d'ici
      }
      const distance = anchor - p; // faire monter la page = doigt qui remonte
      if (distance <= 0) {
        if (pull.get() > 0) setPull(0);
        if (!atEnd()) anchor = null;
        return;
      }
      if (e.cancelable) e.preventDefault();
      setPull(distance);
    };

    const onTouchEnd = () => {
      if (pull.get() > 0 || armedRef.current) release();
      anchor = null;
    };

    const onWheel = (e) => {
      if (!active() || e.ctrlKey || e.metaKey) return;
      const now = performance.now();
      // Nouveau geste (pause depuis le dernier événement) : il ne compte comme tirage
      // que s'il commence alors qu'on est déjà en bas. L'élan d'un défilement normal
      // qui arrive en bas ne crée donc jamais de page.
      if (now - lastWheelAt > PULL_TO_ADD.wheelReleaseMs) wheelStartedAtEnd = atEnd();
      lastWheelAt = now;
      if (!wheelStartedAtEnd) return;
      const delta = optsRef.current.vertical ? e.deltaY : e.deltaX || e.deltaY;
      if (!atEnd() && pull.get() === 0) return;
      if (delta < 0 && pull.get() === 0) return;
      e.preventDefault();
      controls?.stop();
      setPull(pull.get() + delta * PULL_TO_ADD.wheelFactor);
      clearTimeout(wheelTimer);
      // Fin du geste à la molette : plus aucun mouvement pendant un court instant.
      wheelTimer = setTimeout(release, PULL_TO_ADD.wheelReleaseMs);
    };

    root.addEventListener('touchstart', onTouchStart, { passive: true });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd, { passive: true });
    root.addEventListener('touchcancel', onTouchEnd, { passive: true });
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      clearTimeout(wheelTimer);
      controls?.stop();
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchEnd);
      root.removeEventListener('wheel', onWheel);
    };
  }, [scrollRef, pull]);

  return { pull, shift, progress, armed };
};

export default usePullToAddPage;
