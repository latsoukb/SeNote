import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { PAGE_TURN, project, rubberband } from '@/lib/motion';
import { drawPageToCanvas, seyesLoad } from '../lib/drawPage';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { paperColor } from '../lib/paper';
import { shouldIgnoreDrawPointer } from '../lib/pointerInput';
import {
  constrainCurl,
  coverAsVerso,
  curlGeometry,
  curlProgress,
  drawCurlShadows,
  toLocal,
} from '../lib/pageCurl';
import PageSheet from './PageSheet';
import { MAX_ZOOM } from './NoteCanvas';
import { clampDezoomOffset, pinchDistance, scaleAbout, sceneOffsetLimits, wheelZoomFactor } from '../lib/zoomRange';
import { canDrawWithPointer, isPenBusy, isPenSessionActive } from '../lib/pointerInput';

const RATIO = PAGE_H / PAGE_W;
const NO_PAN = { x: 0, y: 0 };
const clampZoom = (z, min) => Math.min(MAX_ZOOM, Math.max(min, z));
const midpoint = (touches) => ({
  x: (touches[0].clientX + touches[1].clientX) / 2,
  y: (touches[0].clientY + touches[1].clientY) / 2,
});
/** Résolution maximale d'un aperçu de page (px) : zoomée, la tourne reste légère en mémoire. */
const SNAPSHOT_MAX = 1400;
const PADDING = 8;
/** Mouvement minimal du doigt avant de considérer que c'est un geste (px). */
const SLOP = 10;

/* ── Bande de pages sous 100 % (ticket .scratch/zoom-scene/03) ── */
/** Espace entre deux pages de la bande, en part de la largeur d'une page (grandit avec elle). */
const STRIP_GAP = 0.05;
/** Les voisines apparaissent entre 100 % et 100 % − STRIP_FADE. */
const STRIP_FADE = 0.1;
/** Pages voisines au plus de chaque côté (aperçus légers ; une seule page vivante). */
const STRIP_MAX = 8;
/** Freinage de l'élan, par milliseconde (comme le défilement d'iOS). */
const GLIDE_DECEL = 0.998;
/** En dessous de ce zoom, la bande remplace la tourne. */
const STRIP_BELOW = 1 - 0.005;
const pointerInit = (e) => ({
  pointerId: e.pointerId,
  pointerType: e.pointerType,
  isPrimary: e.isPrimary,
  clientX: e.clientX,
  clientY: e.clientY,
  screenX: e.screenX,
  screenY: e.screenY,
  pressure: e.pressure,
  tiltX: e.tiltX,
  tiltY: e.tiltY,
  width: e.width,
  height: e.height,
  button: e.button,
  buttons: e.buttons,
  bubbles: true,
  cancelable: true,
  composed: true,
});

/**
 * Image fixe d'une page voisine, affichée seulement pendant le geste : une
 * seule page reste vraiment chargée (ADR 0001). Résolution plafonnée pour limiter la mémoire.
 * `verso` : le dos de la page, l'encre se devine à travers le papier.
 */
const PageSnapshot = ({ page, width, height, verso = false, className = '' }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !page) return undefined;
    let cancelled = false;
    const ctx = canvas.getContext('2d');
    const draw = async () => {
      if (cancelled) return;
      await drawPageToCanvas(ctx, page, canvas.width, canvas.height);
      if (verso && !cancelled) coverAsVerso(ctx, canvas.width, canvas.height);
    };
    if (verso) {
      // Papier uni tout de suite, l'encre arrive dès que la page est dessinée.
      ctx.fillStyle = '#fbfaf7';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    draw();
    seyesLoad.then(draw);
    return () => {
      cancelled = true;
    };
  }, [page, width, height, verso]);
  // Densité de l'écran (aperçus nets dans la bande), plafonnée pour la mémoire.
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const res = Math.min(dpr, SNAPSHOT_MAX / Math.max(1, width));
  return (
    <canvas
      ref={ref}
      width={Math.round(width * res)}
      height={Math.round(height * res)}
      className={`block ${className}`}
      style={{ width, height, backgroundColor: paperColor(page) }}
    />
  );
};

/** Emplacement fantôme « Nouvelle page » après la dernière page. */
const NewPageGhost = ({ width, height }) => (
  <div
    className="flex items-center justify-center bg-ui-canvas type-title text-ui-label-2"
    style={{ width, height }}
  >
    <span className="flex h-[calc(100%-16px)] w-[calc(100%-16px)] items-center justify-center rounded-md border-2 border-dashed border-ui-label-3/60">
      Nouvelle page
    </span>
  </div>
);

/**
 * Mode tablette : une seule PageSheet montée à la fois (ADR 0001).
 * La prop key=page.id force un remount complet à chaque changement de page,
 * ce qui libère la RAM du canvas précédent avant d'en créer un nouveau.
 *
 * Tourner la page au doigt, comme un vrai cahier (effet de page, ticket 17) :
 * - la page se replie en suivant le doigt ; le point touché reste sous le doigt,
 *   on peut revenir en arrière en plein geste et rattraper la page qui retombe ;
 * - horizontal (reliure à gauche) par défaut, vertical (reliure en haut) en option ;
 * - au relâchement, l'élan projeté décide ; un ressort finit le mouvement ;
 * - zoomée, le doigt déplace la page (PageSheet) ; au bord, il faut tirer contre
 *   une résistance au-delà de PAGE_TURN.edgePull pour tourner la page ;
 * - après la dernière page, le même geste ajoute une page si l'ajout automatique est actif ;
 * - le stylet écrit toujours ; si le doigt écrit (stylet seul désactivé), pas de geste.
 */
const NativeSinglePageView = ({
  page,
  prevPage,
  nextPage,
  /** Toutes les pages de la section : voisines de la bande sous 100 %. */
  pages = [],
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
  turnDirection = 'horizontal',
  topInset = 0,
  minZoom = 1,
}) => {
  const [penLock, setPenLock] = useState(false);
  const stageRef = useRef(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [mode, setMode] = useState(null); // 'next' | 'prev' | null : page voisine affichée
  const reducedMotion = useReducedMotion();

  const liveRef = useRef(null); // page vivante (PageSheet)
  const prevSheetRef = useRef(null); // page précédente qui revient
  const flapRef = useRef(null); // dos de la page qui tourne
  const fxRef = useRef(null); // ombres
  const turnRef = useRef(null); // { mode, G, P, V, allowed }
  const animRef = useRef(null); // { target, onDone }
  const rafRef = useRef(0);
  const dragRef = useRef(null);
  const overshootRef = useRef(0);
  const touchesRef = useRef(new Set());

  const horizontal = turnDirection !== 'vertical';
  // Zoom de toute la scène (ticket .scratch/zoom-scene) : la feuille elle-même
  // grandit ou rapetisse autour de sa place à 100 %, avec le fond autour.
  // `writePan` est, à tout zoom, son décalage depuis cette place.
  // Pendant un pincement, la mise en page reste figée (`frozen`) et la scène est
  // agrandie comme une image (caméra) ; au relâcher, elle est redessinée nette.
  const [frozen, setFrozen] = useState(null); // { zoom, offset } pendant un pincement
  const cameraRef = useRef(null);
  const layoutZoom = frozen ? frozen.zoom : writeZoom;
  // Hors de 100 % : le doigt déplace la feuille ; à 100 % : il tourne la page.
  const free = Math.abs(layoutZoom - 1) > 0.005;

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
  const fullW = Math.max(0, Math.min(stage.w - PADDING * 2, (stage.h - PADDING * 2) / RATIO));
  const fullH = fullW * RATIO;
  const geometryAt = (z) => {
    const w = fullW * z;
    const h = w * RATIO;
    const bl = (stage.w - w) / 2;
    const bt = PADDING + (fullH - h) / 2;
    const limits = sceneOffsetLimits({ stageW: stage.w, stageH: stage.h, pageW: w, pageH: h, baseLeft: bl, baseTop: bt, zoom: z });
    // Bande : pas d'une page à la suivante, dans le sens de tourne.
    const step = (horizontal ? w : h) + STRIP_GAP * w;
    if (z < STRIP_BELOW) {
      // La bande défile de la première page à la dernière.
      const before = pageIndex * step;
      const after = Math.max(0, pageCount - 1 - pageIndex) * step;
      if (horizontal) {
        limits.minX -= after;
        limits.maxX += before;
      } else {
        limits.minY -= after;
        limits.maxY += before;
      }
    }
    return { pageW: w, pageH: h, baseLeft: bl, baseTop: bt, limits, step };
  };
  const { pageW, pageH, baseLeft, baseTop, limits: offsetLimits, step: stripStep } = geometryAt(layoutZoom);
  const strip = layoutZoom < STRIP_BELOW;
  // Centrée à sa place, puis décalée au doigt dans les bornes (fond découvert limité).
  const offset = frozen
    ? frozen.offset
    : free
      ? clampDezoomOffset(writePan || { x: 0, y: 0 }, offsetLimits).offset
      : { x: 0, y: 0 };
  const pageLeft = baseLeft + offset.x;
  const pageTop = baseTop + offset.y;
  const LW = horizontal ? pageW : pageH;
  const LH = horizontal ? pageH : pageW;

  const canPrev = pageIndex > 0;
  const canNext = pageIndex < pageCount - 1 || autoAddPage;
  const gestureEnabled = stylusOnly !== false;

  /* ── Rendu image par image (styles posés directement, sans React) ── */
  const paint = useCallback(() => {
    const t = turnRef.current;
    const live = liveRef.current;
    const prevEl = prevSheetRef.current;
    const flap = flapRef.current;
    const fx = fxRef.current;
    if (!live) return;
    const ctx = fx?.getContext('2d');
    if (!t) {
      live.style.clipPath = 'none';
      if (flap) flap.style.visibility = 'hidden';
      if (prevEl) prevEl.style.clipPath = 'polygon(0 0, 0 0, 0 0)';
      if (ctx) drawCurlShadows(ctx, null, {});
      return;
    }
    const geo = curlGeometry({ G: t.G, P: t.P, LW, LH, horizontal });
    const sheet = t.mode === 'next' ? live : prevEl;
    if (t.mode === 'prev') live.style.clipPath = 'none';
    if (sheet) sheet.style.clipPath = geo.flat ? 'none' : geo.keepClip;
    if (flap) {
      flap.style.visibility = geo.flat ? 'hidden' : 'visible';
      if (!geo.flat) {
        flap.style.clipPath = geo.flapClip;
        flap.style.transform = geo.flapMatrix;
      }
    }
    if (ctx) {
      drawCurlShadows(ctx, geo, {
        width: stage.w,
        height: stage.h,
        dpr: fx.width / Math.max(1, stage.w),
        ox: pageLeft,
        oy: pageTop,
        progress: curlProgress(t.G, t.P),
      });
    }
  }, [LW, LH, horizontal, pageLeft, pageTop, stage.w, stage.h]);

  // Nouvelle page affichée : plus de pli, plus de page voisine.
  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    animRef.current = null;
    turnRef.current = null;
    dragRef.current = null;
    overshootRef.current = 0;
    setMode(null);
  }, [page?.id]);

  useLayoutEffect(() => {
    paint();
  }, [paint, mode]);

  /* ── Ressort amorti critique, interruptible (même réglage que le prototype) ── */
  const response = reducedMotion ? 0.22 : 0.35;
  const runSpring = useCallback(() => {
    const K = (2 * Math.PI / response) ** 2;
    const C = (4 * Math.PI) / response;
    let last = performance.now();
    const frame = (now) => {
      const t = turnRef.current;
      const a = animRef.current;
      if (!t || !a) return;
      let dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      while (dt > 0) {
        const h = Math.min(dt, 0.004);
        ['u', 'v'].forEach((ax) => {
          const acc = -K * (t.P[ax] - a.target[ax]) - C * t.V[ax];
          t.V[ax] += acc * h;
          t.P[ax] += t.V[ax] * h;
        });
        dt -= h;
      }
      const atRest =
        Math.hypot(t.P.u - a.target.u, t.P.v - a.target.v) < 0.4 && Math.hypot(t.V.u, t.V.v) < 8;
      if (atRest) {
        t.P = { ...a.target };
        paint();
        animRef.current = null;
        a.onDone();
        return;
      }
      paint();
      rafRef.current = requestAnimationFrame(frame);
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(frame);
  }, [paint, response]);

  /** Fin du geste : page tournée ou reposée, selon `turned`. */
  const settle = useCallback(
    (turned, velocity) => {
      const t = turnRef.current;
      if (!t) return;
      const turnedPos = { u: -t.G.u, v: t.G.v };
      const flatPos = { ...t.G };
      t.V = { ...velocity };
      const done = t.mode === 'next' ? turned : !turned;
      animRef.current = {
        target: turned ? turnedPos : flatPos,
        onDone: () => {
          if (!done) {
            turnRef.current = null;
            setMode(null);
            paint();
            return;
          }
          if (t.mode === 'next') {
            if (pageIndex >= pageCount - 1) onAutoAddPage?.();
            else onTurnPage(pageIndex + 1);
          } else {
            onTurnPage(pageIndex - 1);
          }
          // Zoomée : la nouvelle page s'ouvre sur le bord par lequel on arrive, pas au centre.
          if (entryOffsetRef.current) onWritePanChange?.(entryOffsetRef.current(t.mode));
        },
      };
      runSpring();
    },
    [paint, runSpring, pageIndex, pageCount, onAutoAddPage, onTurnPage, onWritePanChange]
  );

  /** Commence un pli : G est le point saisi (page à plat), P sa position. */
  const beginTurn = useCallback(
    (turnMode, f0, allowed) => {
      if (turnMode === 'next') {
        const G = { u: Math.max(f0.u, LW * 0.3), v: Math.min(Math.max(f0.v, 0), LH) };
        turnRef.current = { mode: 'next', G, P: { ...G }, V: { u: 0, v: 0 }, allowed };
        return 1;
      }
      const G = { u: LW * 0.8, v: Math.min(Math.max(f0.v, 0), LH) };
      turnRef.current = { mode: 'prev', G, P: { u: -G.u, v: G.v }, V: { u: 0, v: 0 }, allowed };
      return (2 * G.u) / LW;
    },
    [LW, LH]
  );

  /* ── Doigt ───────────────────────────────────────────────────────── */
  const local = (e) => {
    const r = stageRef.current.getBoundingClientRect();
    return toLocal(horizontal, e.clientX - r.left - pageLeft, e.clientY - r.top - pageTop);
  };

  const onPointerDown = (e) => {
    // Seulement un doigt qui n'écrit pas (même règle que PageSheet) : jamais le stylet.
    if (!gestureEnabled || e.pointerType !== 'touch' || !shouldIgnoreDrawPointer(e, true)) return;
    if (isPenBusy()) return; // paume posée pendant l'écriture
    touchesRef.current.add(e.pointerId);
    stopGlide(); // le doigt rattrape la bande qui glisse
    if (touchesRef.current.size > 1) {
      // Deuxième doigt : c'est un pincement, on abandonne le geste.
      if (dragRef.current?.engaged && turnRef.current) settle(false, { u: 0, v: 0 });
      dragRef.current = null;
      return;
    }
    overshootRef.current = 0;
    const f0 = local(e);
    const t = turnRef.current;
    if (t && animRef.current) {
      // Interruptible : on reprend la page là où elle est, avec le même rapport doigt/papier.
      cancelAnimationFrame(rafRef.current);
      animRef.current = null;
      dragRef.current = {
        id: e.pointerId,
        f0,
        P0: { ...t.P },
        s: t.mode === 'next' ? 1 : (2 * t.G.u) / LW,
        engaged: true,
        history: [{ t: performance.now(), u: t.P.u, v: t.P.v }],
      };
      return;
    }
    dragRef.current = {
      id: e.pointerId,
      f0,
      P0: null,
      s: 1,
      engaged: false,
      history: [],
      c0: { x: e.clientX, y: e.clientY },
      pan0: { ...offset },
      excess: 0,
    };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId || frozen) return;
    if (free) {
      // Le doigt déplace la feuille ; tirée au-delà du bord, le surplus tourne la page.
      const raw = { x: d.pan0.x + e.clientX - d.c0.x, y: d.pan0.y + e.clientY - d.c0.y };
      const { offset: next, excess } = clampDezoomOffset(raw, offsetLimits);
      if (!strip) {
        // Zoomée : au bord, le surplus tourne la page. Sous 100 %, pas de tourne : la bande défile.
        const along = horizontal ? excess.x : excess.y;
        const inc = along - d.excess;
        d.excess = along;
        if (inc) handleScrollChain(inc, inc);
      }
      d.history.push({ t: performance.now(), x: next.x, y: next.y });
      while (d.history.length > 2 && performance.now() - d.history[0].t > 100) d.history.shift();
      if (next.x !== offset.x || next.y !== offset.y) onWritePanChange?.(next);
      return;
    }
    const f = local(e);
    const du = f.u - d.f0.u;
    const dv = f.v - d.f0.v;
    if (!d.engaged) {
      if (Math.hypot(du, dv) < SLOP) return;
      // Geste surtout transversal : ce n'est pas un changement de page.
      if (Math.abs(dv) > Math.abs(du)) {
        dragRef.current = null;
        return;
      }
      const turnMode = du < 0 ? 'next' : 'prev';
      if (turnMode === 'prev' && !canPrev) {
        dragRef.current = null;
        return;
      }
      d.s = beginTurn(turnMode, d.f0, turnMode === 'next' ? canNext : true);
      d.P0 = { ...turnRef.current.P };
      d.engaged = true;
      setMode(turnMode);
    }
    const t = turnRef.current;
    if (!t) return;
    let mu = du * d.s;
    // Dernière page sans ajout automatique : le papier résiste et revient.
    if (!t.allowed) mu = -rubberband(-mu, LW * 0.5, PAGE_TURN.resistance);
    const P = { u: d.P0.u + mu, v: d.P0.v + dv * (t.mode === 'next' ? 1 : 0.6) };
    t.P = constrainCurl(P, t.G, LH);
    d.history.push({ t: performance.now(), u: t.P.u, v: t.P.v });
    while (d.history.length > 2 && performance.now() - d.history[0].t > 100) d.history.shift();
    paint();
  };

  const onPointerEnd = (e) => {
    touchesRef.current.delete(e.pointerId);
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    const t = turnRef.current;

    if (free && strip) {
      // Lâché : la bande continue sur son élan, puis la page la plus au centre devient courante.
      const h = d.history;
      let v = 0;
      if (h.length >= 2 && e.type !== 'pointercancel') {
        const a = h[0];
        const b = h[h.length - 1];
        v = ((horizontal ? b.x - a.x : b.y - a.y) * 1000) / Math.max(1, b.t - a.t);
      }
      glide(v);
      return;
    }
    if (free) {
      const pulled = overshootRef.current;
      overshootRef.current = 0;
      if (!t || pulled === 0) return;
      settle(Math.abs(pulled) > PAGE_TURN.edgePull && t.allowed ? t.mode === 'next' : t.mode !== 'next', {
        u: 0,
        v: 0,
      });
      return;
    }
    if (!d.engaged || !t) return;

    const h = d.history;
    let velocity = { u: 0, v: 0 };
    if (h.length >= 2 && e.type !== 'pointercancel') {
      const a = h[0];
      const b = h[h.length - 1];
      const dt = Math.max(1, b.t - a.t);
      velocity = { u: ((b.u - a.u) * 1000) / dt, v: ((b.v - a.v) * 1000) / dt };
    }
    // L'élan décide : position projetée, puis plus de la moitié du chemin = page tournée.
    const projectedU = t.P.u + project(velocity.u, PAGE_TURN.decelerationRate);
    const turned = t.allowed && (t.G.u - projectedU) / (2 * t.G.u) > 0.5;
    settle(turned, velocity);
  };

  /** Page zoomée arrivée au bord : PageSheet transmet le mouvement en trop. */
  const handleScrollChain = useCallback(
    (dx, dy) => {
      if (!gestureEnabled) return;
      overshootRef.current += horizontal ? dx : dy;
      const o = overshootRef.current;
      const turnMode = o < 0 ? 'next' : 'prev';
      if (turnMode === 'prev' && !canPrev) return;
      const allowed = turnMode === 'next' ? canNext : true;
      if (!turnRef.current || turnRef.current.mode !== turnMode) {
        beginTurn(turnMode, { u: LW * 0.92, v: LH * 0.7 }, allowed);
        setMode(turnMode);
      }
      const t = turnRef.current;
      const pull = rubberband(Math.abs(o), LW, allowed ? PAGE_TURN.resistance : PAGE_TURN.resistance / 2);
      t.P = turnMode === 'next' ? { u: t.G.u - pull, v: t.G.v } : { u: -t.G.u + pull, v: t.G.v };
      paint();
    },
    [gestureEnabled, horizontal, canNext, canPrev, LW, LH, beginTurn, paint]
  );

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  /* ── Bande sous 100 % : élan, puis page courante = la plus au centre ── */
  const stripLive = useRef(null);
  stripLive.current = { offset, step: stripStep, limits: offsetLimits, pageIndex, pageCount, horizontal, onTurnPage, onWritePanChange };
  const glideRaf = useRef(0);
  const stopGlide = () => {
    cancelAnimationFrame(glideRaf.current);
    glideRaf.current = 0;
  };
  /** La page la plus proche du centre devient courante, sans rien déplacer à l'écran. */
  const recenterStrip = useCallback((o) => {
    const s = stripLive.current;
    const cur = o || s.offset;
    const along = s.horizontal ? cur.x : cur.y;
    const k = Math.min(Math.max(Math.round(-along / s.step), -s.pageIndex), s.pageCount - 1 - s.pageIndex);
    if (!k) return;
    s.onTurnPage(s.pageIndex + k);
    // Après onTurnPage (qui remet le décalage à zéro) : la nouvelle page courante reste où elle est.
    s.onWritePanChange?.(s.horizontal ? { x: cur.x + k * s.step, y: cur.y } : { x: cur.x, y: cur.y + k * s.step });
  }, []);
  const glide = (v0) => {
    stopGlide();
    const s = stripLive.current;
    const ax = s.horizontal ? 'x' : 'y';
    const lo = s.horizontal ? s.limits.minX : s.limits.minY;
    const hi = s.horizontal ? s.limits.maxX : s.limits.maxY;
    let pos = s.offset[ax];
    let v = v0;
    let last = performance.now();
    const cross = s.offset;
    const frame = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      pos += v * dt;
      v *= GLIDE_DECEL ** (dt * 1000);
      if (pos < lo || pos > hi) {
        pos = Math.min(hi, Math.max(lo, pos));
        v = 0;
      }
      const o = { ...cross, [ax]: pos };
      if (Math.abs(v) < 50) {
        glideRaf.current = 0;
        if (o[ax] !== stripLive.current.offset[ax]) stripLive.current.onWritePanChange?.(o);
        recenterStrip(o);
        return;
      }
      stripLive.current.onWritePanChange?.(o);
      glideRaf.current = requestAnimationFrame(frame);
    };
    if (Math.abs(v) < 50) {
      recenterStrip();
      return;
    }
    glideRaf.current = requestAnimationFrame(frame);
  };
  useEffect(() => () => cancelAnimationFrame(glideRaf.current), []);

  /* ── Stylet posé sur une voisine : elle devient la page vivante, et le trait commencé y est rejoué ── */
  const pendingPenRef = useRef(null); // { pageId, pointerId, queue, cleanup }
  const onPenDownCapture = (e) => {
    if (e.pointerType === 'pen') {
      // La paume posée avant la pointe avait commencé un geste : abandonné.
      stopGlide();
      touchesRef.current.clear();
      if (dragRef.current?.engaged && turnRef.current) settle(false, { u: 0, v: 0 });
      dragRef.current = null;
    }
    if (e.pointerType === 'touch' || !canDrawWithPointer(e, stylusOnly !== false)) return;
    if (e.target.closest?.('[data-shape-handle]')) return; // on réajuste une forme, on n'écrit pas
    const cell = e.target.closest?.('[data-strip-k]');
    if (!cell) return;
    const k = Number(cell.getAttribute('data-strip-k'));
    const target = pages[pageIndex + k];
    if (!k || !target) return;
    e.preventDefault();
    e.stopPropagation();
    stopGlide();
    pendingPenRef.current?.cleanup();
    const queue = [{ type: 'pointerdown', init: pointerInit(e) }];
    const id = e.pointerId;
    const track = (ev) => {
      if (ev.pointerId !== id) return;
      queue.push({ type: ev.type, init: pointerInit(ev) });
    };
    window.addEventListener('pointermove', track, true);
    window.addEventListener('pointerup', track, true);
    window.addEventListener('pointercancel', track, true);
    const cleanup = () => {
      window.removeEventListener('pointermove', track, true);
      window.removeEventListener('pointerup', track, true);
      window.removeEventListener('pointercancel', track, true);
    };
    pendingPenRef.current = { pageId: target.id, queue, cleanup };
    onTurnPage(pageIndex + k);
    onWritePanChange?.(horizontal ? { x: offset.x + k * stripStep, y: offset.y } : { x: offset.x, y: offset.y + k * stripStep });
  };
  // La voisine est devenue la page vivante : on lui rejoue le début du trait.
  useEffect(() => {
    const pending = pendingPenRef.current;
    if (!pending || pending.pageId !== page?.id) return undefined;
    const raf = requestAnimationFrame(() => {
      pendingPenRef.current = null;
      pending.cleanup();
      const layer = liveRef.current?.querySelector('[data-pointer-layer]');
      if (!layer) return;
      pending.queue.forEach(({ type, init }) => layer.dispatchEvent(new PointerEvent(type, init)));
    });
    return () => cancelAnimationFrame(raf);
  }, [page?.id]);

  /** Zoomée (> 100 %), après une tourne : décalage qui montre le bord d'entrée de la nouvelle page. */
  const entryOffsetRef = useRef(null);
  entryOffsetRef.current =
    layoutZoom > 1.005
      ? (turnMode) => {
          const L = offsetLimits;
          const next = turnMode === 'next';
          return horizontal
            ? { x: next ? L.maxX : L.minX, y: offset.y }
            : { x: offset.x, y: next ? L.maxY : L.minY };
        }
      : null;

  /* ── Pincement et Ctrl + molette : toute la scène (feuille et fond) ── */
  const sceneRef = useRef(null);
  sceneRef.current = {
    writeZoom,
    offset,
    minZoom,
    geometryAt,
    pageLeft,
    pageTop,
    onWriteZoomChange,
    onWritePanChange,
    horizontal,
    pageIndex,
    pageCount,
    onTurnPage,
    recenterStrip,
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    let pinch = null;
    const onInstrument = (t) => Boolean(t?.target?.closest?.('[data-instrument]'));
    const stagePoint = (cx, cy) => {
      const r = el.getBoundingClientRect();
      return { x: cx - r.left, y: cy - r.top };
    };
    /** Coin de la feuille et zoom → décalage depuis sa place à ce zoom. */
    const offsetFor = (z, left, top) => {
      const g = sceneRef.current.geometryAt(z);
      return { x: left - g.baseLeft, y: top - g.baseTop };
    };
    /**
     * Nouveau zoom et décalage. Revenue à 100 % ou plus depuis la bande, la page
     * sous les doigts (ou le pointeur) devient courante, là où elle est.
     */
    const commit = (z, o, f) => {
      const sc = sceneRef.current;
      sc.onWriteZoomChange?.(z);
      const g = sc.geometryAt(z);
      if (z >= STRIP_BELOW && f) {
        const along = sc.horizontal ? f.x - (g.baseLeft + o.x) : f.y - (g.baseTop + o.y);
        const size = sc.horizontal ? g.pageW : g.pageH;
        const k = Math.min(
          Math.max(Math.floor((along + (g.step - size) / 2) / g.step), -sc.pageIndex),
          sc.pageCount - 1 - sc.pageIndex
        );
        if (k) {
          sc.onTurnPage(sc.pageIndex + k);
          sc.onWritePanChange?.(sc.horizontal ? { x: o.x + k * g.step, y: o.y } : { x: o.x, y: o.y + k * g.step });
          return;
        }
      }
      sc.onWritePanChange?.(o);
    };
    let wheelPanTimer = 0;

    const start = (e) => {
      if (e.touches.length !== 2) return;
      if ([...e.touches].some(onInstrument) || isPenBusy()) return;
      const sc = sceneRef.current;
      if (!sc.onWriteZoomChange) return;
      const f0 = stagePoint(midpoint(e.touches).x, midpoint(e.touches).y);
      pinch = {
        z0: sc.writeZoom,
        left0: sc.pageLeft,
        top0: sc.pageTop,
        f0,
        f: f0,
        dist0: Math.max(1, pinchDistance(e.touches)),
        z: sc.writeZoom,
      };
      setFrozen({ zoom: sc.writeZoom, offset: { ...sc.offset } });
    };
    const move = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const sc = sceneRef.current;
      if (isPenSessionActive()) {
        // Le stylet arrive : deux contacts de paume ne zooment pas la feuille.
        sc.onWriteZoomChange(pinch.z0);
        pinch = null;
        setFrozen(null);
        return;
      }
      const z = clampZoom((pinch.z0 * pinchDistance(e.touches)) / pinch.dist0, sc.minZoom);
      const m = midpoint(e.touches);
      pinch.f = stagePoint(m.x, m.y);
      pinch.z = z;
      const s = z / pinch.z0;
      // p ↦ f + (p − f0)·s : les doigts gardent le même point de la feuille, et la déplacent.
      const cam = cameraRef.current;
      if (cam) {
        cam.style.transform = `translate(${pinch.f.x - pinch.f0.x * s}px, ${pinch.f.y - pinch.f0.y * s}px) scale(${s})`;
      }
      if (Math.abs(z - sc.writeZoom) > 0.001) sc.onWriteZoomChange(z); // la pastille suit
    };
    const end = (e) => {
      if (!pinch || e.touches.length >= 2) return;
      const p = pinch;
      pinch = null;
      const s = p.z / p.z0;
      const left = p.f.x + (p.left0 - p.f0.x) * s;
      const top = p.f.y + (p.top0 - p.f0.y) * s;
      setFrozen(null);
      commit(p.z, offsetFor(p.z, left, top), p.f);
    };
    const wheel = (e) => {
      const sc = sceneRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        if (!sc.onWriteZoomChange) return;
        const z = clampZoom(sc.writeZoom * wheelZoomFactor(e), sc.minZoom);
        const f = stagePoint(e.clientX, e.clientY);
        const r = z / sc.writeZoom;
        commit(z, offsetFor(z, scaleAbout(sc.pageLeft, f.x, r), scaleAbout(sc.pageTop, f.y, r)), f);
        return;
      }
      if (Math.abs(sc.writeZoom - 1) <= 0.005) return;
      // Molette ou pavé tactile : on se déplace sur la feuille (ou la bande, qui se recale à l'arrêt).
      e.preventDefault();
      e.stopPropagation();
      const next = { x: sc.offset.x - e.deltaX, y: sc.offset.y - e.deltaY };
      sc.onWritePanChange?.(next);
      clearTimeout(wheelPanTimer);
      if (sc.writeZoom < STRIP_BELOW) {
        wheelPanTimer = setTimeout(() => sceneRef.current.recenterStrip(), 160);
      }
    };

    // Suite du pincement sur la fenêtre : le doigt peut être posé sur une voisine
    // de la bande qui disparaît en plein geste (ses événements ne remonteraient plus).
    el.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end, { passive: true });
    window.addEventListener('touchcancel', end, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false, capture: true });
    return () => {
      clearTimeout(wheelPanTimer);
      el.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
      el.removeEventListener('wheel', wheel, { capture: true });
    };
  }, []);

  // Fin du pincement : la mise en page nette remplace l'image agrandie, sans clignotement.
  useLayoutEffect(() => {
    if (!frozen && cameraRef.current) cameraRef.current.style.transform = '';
  }, [frozen]);

  // Après un zoom ou un changement de taille, la feuille reste dans ses bornes.
  useEffect(() => {
    if (frozen || !onWritePanChange) return;
    const p = writePan || { x: 0, y: 0 };
    if (p.x !== offset.x || p.y !== offset.y) onWritePanChange({ x: offset.x, y: offset.y });
  }, [frozen, writePan, offset.x, offset.y, onWritePanChange]);

  if (!page) {
    return (
      <div className="flex-1 flex items-center justify-center text-ui-label-2 type-callout">
        Aucune page
      </div>
    );
  }

  const box = { left: pageLeft, top: pageTop, width: pageW, height: pageH };
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const turningPage = mode === 'prev' ? prevPage : page;

  // Bande : les voisines visibles, en aperçus ; elles arrivent en fondu depuis 100 %
  // (writeZoom suit les doigts pendant un pincement, la mise en page reste figée).
  // Pendant un pincement parti de la bande, elle reste visible jusqu'au relâcher.
  const stripZoom = frozen ? Math.min(layoutZoom, writeZoom) : writeZoom;
  const showStrip = strip || stripZoom < STRIP_BELOW;
  const stripOpacity = Math.min(1, Math.max(0, (1 - stripZoom) / STRIP_FADE));
  const neighbours = [];
  if (showStrip && stripOpacity > 0) {
    const cam = frozen ? Math.max(1, layoutZoom / Math.max(0.05, writeZoom)) : 1; // dézoom en cours : plus de place
    for (let k = -STRIP_MAX; k <= STRIP_MAX; k += 1) {
      const p = pages[pageIndex + k];
      if (!k || !p) continue;
      const left = horizontal ? pageLeft + k * stripStep : pageLeft;
      const top = horizontal ? pageTop : pageTop + k * stripStep;
      const visible = horizontal
        ? left + pageW > -stage.w * (cam - 1) && left < stage.w * cam
        : top + pageH > -stage.h * (cam - 1) && top < stage.h * cam;
      if (visible) neighbours.push({ k, p, left, top });
    }
  }

  return (
    <div
      className="flex-1 min-h-0 overflow-hidden bg-ui-canvas flex flex-col"
      style={{ paddingTop: topInset }}
    >
      <div
        ref={stageRef}
        data-reach-bounds
        className="relative flex-1 min-h-0 w-full overflow-hidden"
        style={{ touchAction: gestureEnabled && !penLock ? 'none' : 'pan-y' }}
        onPointerDownCapture={onPenDownCapture}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {pageW > 0 ? (
          <>
            {/* Caméra : pendant un pincement, toute la scène est agrandie d'un bloc. */}
            <div ref={cameraRef} className="absolute inset-0" style={{ transformOrigin: '0 0' }}>
            {/* Sous 100 % : pages voisines de la bande (aperçus ; le stylet les rend vivantes). */}
            {neighbours.map(({ k, p, left, top }) => (
              <div
                key={p.id}
                data-strip-k={k}
                className="absolute shadow-[0_2px_10px_rgb(0_0_0/0.18)]"
                style={{ left, top, width: pageW, height: pageH, opacity: stripOpacity }}
              >
                <PageSnapshot page={p} width={pageW} height={pageH} />
              </div>
            ))}
            {/* Page suivante, sous la page qui tourne. */}
            {mode === 'next' ? (
              <div aria-hidden="true" className="absolute shadow-[0_2px_10px_rgb(0_0_0/0.18)]" style={box}>
                {nextPage ? (
                  <PageSnapshot page={nextPage} width={pageW} height={pageH} />
                ) : autoAddPage ? (
                  <NewPageGhost width={pageW} height={pageH} />
                ) : null}
              </div>
            ) : null}

            {/* Page vivante : on écrit dessus ; elle se replie quand on tourne vers la suivante. */}
            <div ref={liveRef} className="absolute" style={box}>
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
                // La vue agrandit la feuille elle-même : PageSheet la remplit, sans zoom interne.
                writeZoom={1}
                writePan={NO_PAN}
                paperZoom={layoutZoom}
                stylusOnly={stylusOnly}
                pageSyncRevision={pageSyncRevision}
                scrollDirection={horizontal ? 'horizontal' : 'vertical'}
                onPenActiveChange={setPenLock}
                penLock={penLock}
              />
            </div>

            {/* Page précédente qui revient par-dessus. */}
            {mode === 'prev' && prevPage ? (
              <div
                ref={prevSheetRef}
                aria-hidden="true"
                className="absolute"
                style={{ ...box, clipPath: 'polygon(0 0, 0 0, 0 0)' }}
              >
                <PageSnapshot page={prevPage} width={pageW} height={pageH} />
              </div>
            ) : null}

            {/* Dos de la page qui tourne. */}
            {mode && turningPage ? (
              <div
                ref={flapRef}
                aria-hidden="true"
                className="absolute"
                style={{ ...box, transformOrigin: '0 0', visibility: 'hidden', willChange: 'transform' }}
              >
                <PageSnapshot page={turningPage} width={pageW} height={pageH} verso />
              </div>
            ) : null}

            </div>

            <canvas
              ref={fxRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0"
              width={Math.round(stage.w * dpr)}
              height={Math.round(stage.h * dpr)}
              style={{ width: stage.w, height: stage.h }}
            />
          </>
        ) : null}
      </div>
    </div>
  );
};

export default NativeSinglePageView;
