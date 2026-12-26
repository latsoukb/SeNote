import React, { useEffect, useRef, useState } from 'react';
import { getShapeHandles, updateShapeFromHandle } from '../lib/shapeGeometry';
import { isPalmTouch, isPenSessionActive } from '../lib/pointerInput';
import { capture } from '../lib/pointer';

/** Zone à toucher (44 px) autour d'un point visible de 14 px. */
const TOUCH = 44;
const SLOP = 4;

/**
 * Points aux extrémités et aux sommets d'une forme : on en tire un pour la réajuster, au doigt
 * ou au stylet. `toPage(clientX, clientY)` donne la position sur la page ; `onDrag` la forme en
 * cours ; `onDrop` la forme finale, ou null si rien n'a bougé.
 */
const ShapeEditor = ({ shape, scale, toPage, onDragStart, onDrag, onDrop, cancelRef }) => {
  const drag = useRef(null);
  const [pressed, setPressed] = useState(null);

  const stop = (commit) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setPressed(null);
    onDrop(commit ? d.last : null, d.pointerType);
  };
  if (cancelRef) cancelRef.current = () => stop(false);
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => stopRef.current(false), []);

  const down = (handle) => (e) => {
    if (drag.current || isPalmTouch(e) || (e.pointerType === 'touch' && isPenSessionActive()) || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      capture(e.currentTarget, e.pointerId);
    } catch {
      /* pointeur déjà levé */
    }
    const at = toPage(e.clientX, e.clientY);
    drag.current = {
      id: e.pointerId,
      pointerType: e.pointerType,
      handle: handle.id,
      // Le point suit sans sauter sous le doigt : on garde l'écart de la prise.
      grab: { x: handle.x - at.x, y: handle.y - at.y },
      x: e.clientX,
      y: e.clientY,
      shape,
      last: null,
    };
    setPressed(handle.id);
    onDragStart(e.pointerType);
  };

  const move = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    if (!d.last && Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLOP) return;
    const at = toPage(e.clientX, e.clientY);
    d.last = updateShapeFromHandle(d.shape, d.handle, { x: at.x + d.grab.x, y: at.y + d.grab.y });
    onDrag(d.last);
  };

  const up = (e) => {
    if (drag.current?.id !== e.pointerId) return;
    e.stopPropagation();
    stop(true);
  };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible" style={{ zIndex: 35 }}>
      {getShapeHandles(shape).map((h) => (
        <div
          key={h.id}
          data-shape-handle={h.id}
          role="button"
          aria-label="Point de la forme : glisser pour réajuster"
          onPointerDown={down(h)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => stop(false)}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute flex cursor-grab touch-none select-none items-center justify-center active:cursor-grabbing"
          style={{ left: h.x * scale - TOUCH / 2, top: h.y * scale - TOUCH / 2, width: TOUCH, height: TOUCH }}
        >
          <span
            className={`h-3.5 w-3.5 rounded-full border-2 border-white bg-brand-600 shadow-md transition-transform duration-100 ${pressed === h.id ? 'scale-150' : ''}`}
          />
        </div>
      ))}
    </div>
  );
};

export default ShapeEditor;
