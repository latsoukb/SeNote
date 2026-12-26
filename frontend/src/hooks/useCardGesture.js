import { useCallback, useEffect, useRef } from 'react';
import { GESTURE_SLOP_PX, LONG_PRESS_MS } from '../lib/motion';
import { capture } from '../lib/pointer';

/**
 * Blocage du défilement pendant un appui long. L'écouteur doit exister AVANT le toucher : ajouté
 * pendant, Chrome sur Android peut déjà avoir donné le geste au défilement. Un seul pour toutes les cartes.
 */
let holding = false;
let users = 0;
const blockScroll = (e) => {
  if (holding && e.cancelable) e.preventDefault();
};
const useScrollBlock = () =>
  useEffect(() => {
    if (users === 0) window.addEventListener('touchmove', blockScroll, { passive: false });
    users += 1;
    return () => {
      users -= 1;
      if (users === 0) window.removeEventListener('touchmove', blockScroll);
    };
  }, []);

/**
 * Geste d'une carte de la bibliothèque, au doigt, au stylet ou à la souris :
 * - appui long puis relâchement sans bouger → menu de la carte (ouvert au relâchement) ;
 * - appui long puis mouvement → glisser la carte (`onDrag`), pour la ranger dans un dossier ;
 * - mouvement avant la fin de l'appui long → défilement normal, rien d'autre.
 * Le défilement est bloqué pendant l'appui long, sinon le navigateur reprendrait le geste.
 * Le clic qui suit un appui long ou un glisser est absorbé.
 */
export const useCardGesture = ({ onMenu, onDrag, disabled = false, delay = LONG_PRESS_MS }) => {
  const timerRef = useRef(null);
  const startRef = useRef(null);
  const heldRef = useRef(false);
  const draggedRef = useRef(false);
  const absorbRef = useRef(false);
  const menuRef = useRef(onMenu);
  const dragRef = useRef(onDrag);
  menuRef.current = onMenu;
  dragRef.current = onDrag;

  useScrollBlock();

  const release = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    startRef.current = null;
    holding = false;
  }, []);

  useEffect(() => release, [release]);

  const onPointerDown = useCallback(
    (e) => {
      if (disabled || e.button > 0 || e.isPrimary === false) return;
      heldRef.current = false;
      draggedRef.current = false;
      absorbRef.current = false; // un clic avalé à tort ne doit pas bloquer le suivant
      startRef.current = { x: e.clientX, y: e.clientY };
      const target = e.currentTarget;
      const { pointerId } = e;
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        heldRef.current = true;
        holding = true;
        try {
          capture(target, pointerId); // un mouvement rapide de souris ne doit pas sortir de la carte
        } catch {
          /* pointeur déjà relevé */
        }
        if (typeof navigator !== 'undefined') navigator.vibrate?.(8);
      }, delay);
    },
    [delay, disabled]
  );

  const onPointerMove = useCallback(
    (e) => {
      const start = startRef.current;
      if (!start) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > GESTURE_SLOP_PX;
      if (!heldRef.current) {
        // Mouvement avant l'appui long : c'est un défilement.
        if (moved) release();
        return;
      }
      if (moved && !draggedRef.current) {
        draggedRef.current = true;
        absorbRef.current = true;
        dragRef.current?.(e.clientX, e.clientY);
      }
    },
    [release]
  );

  const onPointerUp = useCallback(
    (e) => {
      const start = startRef.current;
      const wasHeld = heldRef.current;
      const dragged = draggedRef.current;
      release();
      heldRef.current = false;
      if (start && wasHeld && !dragged) {
        absorbRef.current = true;
        menuRef.current?.(e.currentTarget);
      }
    },
    [release]
  );

  const onPointerCancel = useCallback(() => {
    release();
    heldRef.current = false;
    draggedRef.current = false;
  }, [release]);

  const onClickCapture = useCallback((e) => {
    if (absorbRef.current) {
      e.preventDefault();
      e.stopPropagation();
      absorbRef.current = false;
    }
  }, []);

  const onContextMenu = useCallback(
    (e) => {
      e.preventDefault();
      // Souris : le clic droit ouvre le menu tout de suite.
      if (!disabled && e.nativeEvent?.pointerType !== 'touch' && !heldRef.current) {
        menuRef.current?.(e.currentTarget);
      }
    },
    [disabled]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onClickCapture,
    onContextMenu,
  };
};

export default useCardGesture;
