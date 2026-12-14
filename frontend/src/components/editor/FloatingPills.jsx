import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { SPRING } from '@/lib/motion';

/** Délai avant qu'une pastille disparaisse (ms) : « une seconde après » (spec section 3). */
const HIDE_AFTER_MS = 1000;
/** La pastille de zoom reste un peu plus longtemps : on peut la toucher pour réinitialiser. */
const ZOOM_HIDE_AFTER_MS = 1800;

/** Rend `true` à chaque changement de `signal`, puis `false` après `delay`. */
const useFlash = (signal, delay, skipFirst = true) => {
  const [visible, setVisible] = useState(false);
  const first = useRef(skipFirst);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    setVisible(true);
    const t = setTimeout(() => setVisible(false), delay);
    return () => clearTimeout(t);
  }, [signal, delay]);
  return [visible, setVisible];
};

// Sombre dans les deux thèmes : la pastille passe au-dessus d'une page blanche.
const pillClass =
  'pointer-events-auto flex h-9 items-center rounded-full bg-black/70 px-4 type-footnote font-semibold tabular-nums text-white shadow-lg backdrop-blur-md';

const pillMotion = {
  initial: { opacity: 0, y: 8, scale: 0.96 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 8, scale: 0.96 },
  transition: SPRING,
};

/**
 * Pastilles posées en bas de la page (spec section 3) :
 * - « 3 / 12 » quand la page change ou pendant le défilement ;
 * - le pourcentage pendant un pincement ; un tap dessus revient au zoom par défaut.
 * `activity` change à chaque défilement pour réafficher le compteur.
 */
const FloatingPills = ({ pageIndex, pageCount, activity, zoom, onResetZoom }) => {
  const [pageVisible] = useFlash(`${pageIndex}/${pageCount}/${activity}`, HIDE_AFTER_MS);
  const [zoomVisible, setZoomVisible] = useFlash(Math.round(zoom * 100), ZOOM_HIDE_AFTER_MS);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center gap-2 pb-[env(safe-area-inset-bottom,0px)]"
      aria-live="polite"
    >
      <AnimatePresence>
        {zoomVisible ? (
          <motion.button
            key="zoom"
            type="button"
            {...pillMotion}
            className={pillClass}
            onClick={() => {
              onResetZoom();
              setZoomVisible(false);
            }}
            aria-label={`Zoom ${Math.round(zoom * 100)} %, toucher pour revenir au zoom par défaut`}
          >
            {Math.round(zoom * 100)} %
          </motion.button>
        ) : null}
        {pageVisible ? (
          <motion.div key="page" {...pillMotion} className={pillClass}>
            {pageIndex + 1} / {pageCount}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

export default FloatingPills;
