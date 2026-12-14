import { useCallback, useEffect, useRef } from 'react';
import { GESTURE_SLOP_PX, LONG_PRESS_MS } from '../lib/motion';

/**
 * Appui long au doigt ou au stylet (et clic droit à la souris).
 * Renvoie des gestionnaires à étaler sur l'élément : {...useLongPress(open)}.
 * - Annulé si le pointeur bouge de plus de GESTURE_SLOP_PX (c'était un défilement).
 * - Le clic qui suit un appui long déclenché est absorbé, pour ne pas ouvrir
 *   l'élément en même temps que son menu.
 * - Le menu contextuel natif d'Android est bloqué.
 */
export const useLongPress = (onLongPress, { delay = LONG_PRESS_MS, disabled = false } = {}) => {
  const timerRef = useRef(null);
  const startRef = useRef(null);
  const firedRef = useRef(false);
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const cancel = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    startRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const onPointerDown = useCallback(
    (e) => {
      if (disabled || e.button > 0) return;
      firedRef.current = false;
      startRef.current = { x: e.clientX, y: e.clientY };
      const target = e.currentTarget;
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        firedRef.current = true;
        timerRef.current = null;
        if (typeof navigator !== 'undefined') navigator.vibrate?.(8);
        callbackRef.current?.(target);
      }, delay);
    },
    [delay, disabled]
  );

  const onPointerMove = useCallback(
    (e) => {
      const start = startRef.current;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > GESTURE_SLOP_PX) cancel();
    },
    [cancel]
  );

  const onClickCapture = useCallback((e) => {
    if (firedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      firedRef.current = false;
    }
  }, []);

  const onContextMenu = useCallback(
    (e) => {
      e.preventDefault();
      // Souris : le clic droit ouvre le menu tout de suite.
      if (!disabled && !firedRef.current && e.nativeEvent?.pointerType !== 'touch' && !timerRef.current) {
        callbackRef.current?.(e.currentTarget);
      }
    },
    [disabled]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onClickCapture,
    onContextMenu,
  };
};

export default useLongPress;
