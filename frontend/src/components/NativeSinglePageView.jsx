import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { PAGE_TURN, project, rubberband } from '@/lib/motion';
import { drawPageToCanvas, seyesLoad } from '../lib/drawPage';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { shouldIgnoreDrawPointer } from '../lib/pointerInput';
import PageSheet from './PageSheet';

const RATIO = PAGE_H / PAGE_W;
const PADDING = 8;
/** Mouvement minimal du doigt avant de considérer que c'est un geste (px). */
const SLOP = 10;

/**
 * Image fixe d'une page voisine, affichée seulement pendant le geste : une
 * seule page reste vraiment chargée (ADR 0001). Rendu à 1x pour limiter la mémoire.
 */
const PageSnapshot = ({ page, width, height }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !page) return undefined;
    let cancelled = false;
    const ctx = canvas.getContext('2d');
    const draw = () => !cancelled && drawPageToCanvas(ctx, page, canvas.width, canvas.height);
    draw();
    seyesLoad.then(draw);
    return () => {
      cancelled = true;
    };
  }, [page, width, height]);
  return (
    <canvas
      ref={ref}
      width={Math.round(width)}
      height={Math.round(height)}
      className="block rounded-sm bg-white shadow-[0_2px_10px_rgb(0_0_0/0.18)]"
      style={{ width, height }}
    />
  );
};

/** Emplacement fantôme « Nouvelle page » après la dernière page. */
const NewPageGhost = ({ width, height }) => (
  <div
    className="flex items-center justify-center rounded-md border-2 border-dashed border-ui-label-3/60 type-title text-ui-label-2"
    style={{ width, height }}
  >
    Nouvelle page
  </div>
);

/**
 * Mode tablette : une seule PageSheet montée à la fois (ADR 0001).
 * La prop key=page.id force un remount complet à chaque changement de page,
 * ce qui libère la RAM du canvas précédent avant d'en créer un nouveau.
 *
 * Tourner la page au doigt (spec section 5) :
 * - au zoom par défaut, la page entière tient à l'écran ; un glissement dans le
 *   sens de défilement la fait suivre le doigt, et l'élan décide au relâchement ;
 * - zoomée, le doigt déplace la page (PageSheet) ; au bord, il faut tirer contre
 *   une résistance au-delà de PAGE_TURN.edgePull pour tourner la page ;
 * - après la dernière page, le même geste ajoute une page si l'ajout automatique est actif ;
 * - le stylet écrit toujours ; si le doigt écrit (stylet seul désactivé), pas de geste.
 */
const NativeSinglePageView = ({
  page,
  prevPage,
  nextPage,
  pageIndex,
  pageCount,
  onTurnPage,
  autoAddPage,
  onAutoAddPage,
  tool,
  color,
  thickness,
  onPageUpdate,
  pushUndo,
  writeZoom,
  onWriteZoomChange,
  writePan,
  onWritePanChange,
  stylusOnly,
  pageSyncRevision,
  scrollDirection,
  topInset = 0,
}) => {
  const [penLock, setPenLock] = useState(false);
  const stageRef = useRef(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [neighbor, setNeighbor] = useState(0); // -1 précédente, +1 suivante, 0 aucune
  const shift = useMotionValue(0);
  const dragRef = useRef(null);
  const overshootRef = useRef(0);
  const touchesRef = useRef(new Set());
  const controlsRef = useRef(null);

  const vertical = scrollDirection !== 'horizontal';
  const zoomed = writeZoom > 1.01;

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const update = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Au zoom par défaut, la page entière tient dans l'écran.
  const pageW = Math.max(0, Math.min(stage.w - PADDING * 2, (stage.h - PADDING * 2) / RATIO));
  const pageH = pageW * RATIO;
  const pageLen = vertical ? pageH : pageW;
  const step = pageLen + PAGE_TURN.gap;
  const pos = useTransform(shift, (v) => v);
  const prevPos = useTransform(shift, (v) => v - step);
  const nextPos = useTransform(shift, (v) => v + step);

  const canPrev = pageIndex > 0;
  const canNext = pageIndex < pageCount - 1 || autoAddPage;
  const gestureEnabled = stylusOnly !== false;

  // Nouvelle page affichée : la pile revient à sa place.
  useEffect(() => {
    controlsRef.current?.stop();
    shift.set(0);
    setNeighbor(0);
    overshootRef.current = 0;
  }, [page?.id, shift]);

  const finish = useCallback(
    (direction, velocity) => {
      controlsRef.current?.stop();
      const target = direction === 0 ? 0 : -direction * step;
      controlsRef.current = animate(shift, target, {
        ...PAGE_TURN.spring,
        velocity,
        onComplete: () => {
          if (direction === 0) {
            setNeighbor(0);
            return;
          }
          if (direction === 1 && pageIndex >= pageCount - 1) onAutoAddPage?.();
          else onTurnPage(pageIndex + direction);
        },
      });
    },
    [step, shift, pageIndex, pageCount, onAutoAddPage, onTurnPage]
  );

  /** Position du doigt le long de l'axe de défilement. */
  const axis = (e) => (vertical ? e.clientY : e.clientX);
  const cross = (e) => (vertical ? e.clientX : e.clientY);

  const onPointerDown = (e) => {
    // Seulement un doigt qui n'écrit pas (même règle que PageSheet) : jamais le stylet.
    if (!gestureEnabled || e.pointerType !== 'touch' || !shouldIgnoreDrawPointer(e, true)) return;
    touchesRef.current.add(e.pointerId);
    if (touchesRef.current.size > 1) {
      // Deuxième doigt : c'est un pincement, on abandonne le geste.
      if (dragRef.current?.engaged) finish(0, 0);
      dragRef.current = null;
      return;
    }
    controlsRef.current?.stop(); // interruptible : on repart de la position affichée
    overshootRef.current = 0;
    dragRef.current = {
      id: e.pointerId,
      start: axis(e),
      startCross: cross(e),
      shift: shift.get(),
      engaged: false,
      history: [{ t: performance.now(), p: axis(e) }],
    };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = axis(e);
    d.history.push({ t: performance.now(), p });
    if (d.history.length > 8) d.history.shift();
    if (zoomed) return; // zoomée : PageSheet déplace la page, le bord passe par onScrollChain

    const delta = p - d.start;
    if (!d.engaged) {
      if (Math.abs(delta) < SLOP) return;
      // Geste surtout transversal : ce n'est pas un changement de page.
      if (Math.abs(cross(e) - d.startCross) > Math.abs(delta)) {
        dragRef.current = null;
        return;
      }
      d.engaged = true;
    }
    let raw = d.shift + delta;
    if (raw > 0 && !canPrev) raw = rubberband(raw, pageLen, PAGE_TURN.resistance);
    if (raw < 0 && !canNext) raw = rubberband(raw, pageLen, PAGE_TURN.resistance);
    setNeighbor(raw > 0 ? -1 : raw < 0 ? 1 : 0);
    shift.set(raw);
  };

  const onPointerEnd = (e) => {
    touchesRef.current.delete(e.pointerId);
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;

    const now = performance.now();
    const recent = d.history.filter((h) => now - h.t < 100);
    const first = recent[0] || d.history[0];
    const last = d.history[d.history.length - 1];
    const velocity = e.type === 'pointercancel' ? 0 : ((last.p - first.p) / Math.max(1, last.t - first.t)) * 1000;

    if (zoomed) {
      const pulled = overshootRef.current;
      overshootRef.current = 0;
      if (pulled === 0) return;
      const dir = pulled < 0 ? 1 : -1;
      const allowed = dir === 1 ? canNext : canPrev;
      finish(Math.abs(pulled) > PAGE_TURN.edgePull && allowed ? dir : 0, velocity);
      return;
    }
    if (!d.engaged) return;

    // L'élan décide : position projetée comparée au seuil.
    const projected = shift.get() + project(velocity, PAGE_TURN.decelerationRate);
    const threshold = PAGE_TURN.distance * pageLen;
    let dir = 0;
    if (projected < -threshold && canNext) dir = 1;
    else if (projected > threshold && canPrev) dir = -1;
    finish(dir, velocity);
  };

  /** Page zoomée arrivée au bord : PageSheet transmet le mouvement en trop. */
  const handleScrollChain = useCallback(
    (dx, dy) => {
      if (!gestureEnabled) return;
      overshootRef.current += vertical ? dy : dx;
      const o = overshootRef.current;
      const allowed = o < 0 ? canNext : canPrev;
      setNeighbor(o > 0 ? -1 : o < 0 ? 1 : 0);
      shift.set(rubberband(o, pageLen, allowed ? PAGE_TURN.resistance : PAGE_TURN.resistance / 2));
    },
    [gestureEnabled, vertical, canNext, canPrev, pageLen, shift]
  );

  if (!page) {
    return (
      <div className="flex-1 flex items-center justify-center text-ui-label-2 type-callout">
        Aucune page
      </div>
    );
  }

  const axisStyle = (value) => (vertical ? { y: value } : { x: value });
  const neighborPage = neighbor === -1 ? prevPage : neighbor === 1 ? nextPage : null;

  return (
    <div
      className="flex-1 min-h-0 overflow-hidden bg-ui-canvas flex flex-col"
      style={{ paddingTop: topInset }}
    >
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 w-full"
        style={{ touchAction: gestureEnabled && !penLock ? 'none' : 'pan-y' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {pageW > 0 ? (
          <>
            {neighbor !== 0 ? (
              <motion.div
                aria-hidden="true"
                className="absolute"
                style={{
                  left: (stage.w - pageW) / 2,
                  top: PADDING,
                  ...axisStyle(neighbor === -1 ? prevPos : nextPos),
                }}
              >
                {neighborPage ? (
                  <PageSnapshot page={neighborPage} width={pageW} height={pageH} />
                ) : neighbor === 1 && autoAddPage ? (
                  <NewPageGhost width={pageW} height={pageH} />
                ) : null}
              </motion.div>
            ) : null}
            <motion.div
              className="absolute"
              style={{ left: (stage.w - pageW) / 2, top: PADDING, width: pageW, ...axisStyle(pos) }}
            >
              <PageSheet
                key={page.id}
                page={page}
                displayWidth={pageW}
                tool={tool}
                color={color}
                thickness={thickness}
                onChange={(patch) => onPageUpdate(page.id, patch)}
                pushUndo={(snap) => pushUndo(page.id, snap)}
                isActive
                writeZoom={writeZoom}
                writePan={writePan}
                onWritePanChange={onWritePanChange}
                onWriteZoomChange={onWriteZoomChange}
                stylusOnly={stylusOnly}
                pageSyncRevision={pageSyncRevision}
                scrollDirection={scrollDirection}
                onPenActiveChange={setPenLock}
                penLock={penLock}
                onScrollChain={handleScrollChain}
              />
            </motion.div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default NativeSinglePageView;
