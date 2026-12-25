import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Bande sensible au bord (px) et vitesse maximale (px par image). */
const EDGE_PX = 72;
const EDGE_SPEED = 14;

const targetAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-drop-id]') || null;

/**
 * Session de glisser d'un cahier ou d'un dossier vers une cible (dossier, fil d'Ariane, « sortir »).
 *
 * - Les cibles sont les éléments portant `data-drop-id` : 'root' (Tous les cahiers) ou 'folder:<id>'.
 * - La cible survolée reçoit la classe `drop-hover` (si le dépôt est permis par `canDrop`).
 * - Le dépôt a lieu au relâchement, sur la cible sous le doigt, le stylet ou la souris.
 * - Près du haut ou du bas de `scrollerRef`, la liste défile toute seule.
 * - Échap annule. Le défilement est bloqué pendant le glisser.
 *
 * `begin(payload, x, y)` démarre la session (appelé par la carte après l'appui long).
 */
export const useDragMove = ({ canDrop, onDrop, scrollerRef }) => {
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);
  const ghostRef = useRef(null);
  const posRef = useRef({ x: 0, y: 0 });
  const overRef = useRef(null);
  const canDropRef = useRef(canDrop);
  const onDropRef = useRef(onDrop);
  canDropRef.current = canDrop;
  onDropRef.current = onDrop;

  const placeGhost = useCallback((x, y) => {
    posRef.current = { x, y };
    if (ghostRef.current) ghostRef.current.style.transform = `translate(${x}px, ${y}px)`;
  }, []);

  const setHover = useCallback((el) => {
    if (overRef.current === el) return;
    overRef.current?.classList.remove('drop-hover');
    overRef.current = el;
    const cur = sessionRef.current;
    if (el && cur && canDropRef.current(cur, el.dataset.dropId)) el.classList.add('drop-hover');
  }, []);

  const endRef = useRef(null);
  // Les gestionnaires sont gardés dans des refs pour pouvoir les retirer à l'identique.
  const onMoveRef = useRef(null);
  const onUpRef = useRef(null);
  const onKeyRef = useRef(null);
  const blockRef = useRef((e) => e.cancelable && e.preventDefault());

  const end = useCallback(() => {
    window.removeEventListener('pointermove', onMoveRef.current);
    window.removeEventListener('pointerup', onUpRef.current);
    window.removeEventListener('pointercancel', endRef.current);
    window.removeEventListener('keydown', onKeyRef.current);
    window.removeEventListener('touchmove', blockRef.current);
    overRef.current?.classList.remove('drop-hover');
    overRef.current = null;
    sessionRef.current = null;
    setSession(null);
  }, []);
  endRef.current = end;

  onMoveRef.current = (e) => {
    placeGhost(e.clientX, e.clientY);
    setHover(targetAt(e.clientX, e.clientY));
  };
  onUpRef.current = (e) => {
    const cur = sessionRef.current;
    const el = targetAt(e.clientX, e.clientY);
    const id = el?.dataset.dropId;
    end();
    if (cur && id && canDropRef.current(cur, id)) onDropRef.current(cur, id);
  };
  onKeyRef.current = (e) => {
    if (e.key === 'Escape') end();
  };

  const begin = useCallback(
    (payload, x, y) => {
      if (sessionRef.current) return;
      sessionRef.current = payload;
      posRef.current = { x, y };
      setSession(payload);
      window.addEventListener('pointermove', onMoveRef.current);
      window.addEventListener('pointerup', onUpRef.current);
      window.addEventListener('pointercancel', endRef.current);
      window.addEventListener('keydown', onKeyRef.current);
      window.addEventListener('touchmove', blockRef.current, { passive: false });
    },
    []
  );

  // Le fantôme est posé dès qu'il apparaît, puis suit le doigt sans nouveau rendu.
  useLayoutEffect(() => {
    if (session) placeGhost(posRef.current.x, posRef.current.y);
  }, [session, placeGhost]);

  // Défilement automatique près des bords : sans lui, une cible hors écran serait inaccessible.
  useEffect(() => {
    if (!session) return undefined;
    let raf = 0;
    const tick = () => {
      const el = scrollerRef?.current;
      if (el) {
        const { x, y } = posRef.current;
        const box = el.getBoundingClientRect();
        const up = Math.min(1, Math.max(0, (box.top + EDGE_PX - y) / EDGE_PX));
        const down = Math.min(1, Math.max(0, (y - (box.bottom - EDGE_PX)) / EDGE_PX));
        if (up || down) {
          const before = el.scrollTop;
          el.scrollTop += (down - up) * EDGE_SPEED;
          if (el.scrollTop !== before) setHover(targetAt(x, y));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [session, scrollerRef, setHover]);

  // Retire les écouteurs si la bibliothèque disparaît en plein glisser.
  useEffect(() => () => {
    if (sessionRef.current) endRef.current?.();
  }, []);

  return { session, begin, ghostRef };
};

export default useDragMove;
