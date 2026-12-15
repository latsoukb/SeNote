import React, { useRef, useEffect, useLayoutEffect, useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import PageSheet from './PageSheet';
import PullToAddIndicator from './editor/PullToAddIndicator';
import { usePullToAddPage } from '../hooks/usePullToAddPage';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import { MAX_ZOOM } from './NoteCanvas';
import { pinchDistance, wheelZoomFactor } from '../lib/zoomRange';
import { isPenSessionActive } from '../lib/pointerInput';

const GAP = 16;
/** Marge verticale de la colonne à 100 % (px) : elle grossit avec la scène. */
const COLUMN_PAD = 10;
/** Ctrl + molette (ou pincement du pavé tactile) : la mise en page nette arrive après cette pause (ms). */
const WHEEL_SETTLE_MS = 140;
const NO_PAN = { x: 0, y: 0 };
/** Durée laissée au défilement animé vers une page ajoutée (ms). */
const SMOOTH_SCROLL_MS = 900;

/** Page la plus visible dans le viewport (gère 2 pages partiellement à l'écran) */
const pickVisiblePageIndex = (root, pageEls, isVertical) => {
  const rootRect = root.getBoundingClientRect();
  const viewportCenter = isVertical
    ? rootRect.top + rootRect.height / 2
    : rootRect.left + rootRect.width / 2;

  let bestIdx = 0;
  let bestScore = -1;

  pageEls.forEach((el, idx) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const span = isVertical ? rect.height : rect.width;
    if (span <= 0) return;

    const visibleStart = isVertical
      ? Math.max(rect.top, rootRect.top)
      : Math.max(rect.left, rootRect.left);
    const visibleEnd = isVertical
      ? Math.min(rect.bottom, rootRect.bottom)
      : Math.min(rect.right, rootRect.right);
    const visible = Math.max(0, visibleEnd - visibleStart);
    const ratio = visible / span;

    const pageCenter = isVertical
      ? rect.top + rect.height / 2
      : rect.left + rect.width / 2;
    const centerDist = Math.abs(pageCenter - viewportCenter);
    const centerWeight = 1 / (1 + centerDist / 200);
    const score = ratio * 0.7 + centerWeight * 0.3;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  return bestIdx;
};

const PdfDocumentView = ({
  notebook,
  pages,
  currentPageIdx,
  onPageChange,
  scrollDirection,
  autoAddPage,
  onAutoAddPage,
  tool,
  color,
  thickness,
  onPageUpdate,
  pushUndo,
  topInset = 0,
  writeZoom = 1,
  onWriteZoomChange,
  stylusOnly = true,
  pageSyncRevision = 0,
  onRegisterScrollToPage,
  minZoom = 1,
  /** Zoom où une page tient en hauteur dans la colonne (« page entière »). */
  onWholePageZoomChange,
}) => {
  const scrollRef = useRef(null);
  const pageRefs = useRef([]);
  // Page ajoutée par le tirage : on glisse jusqu'à elle (au lieu d'y sauter).
  const smoothNextRestoreRef = useRef(false);
  const scrollSyncRef = useRef(false);
  const scrollSyncReadyRef = useRef(false);
  const currentPageIdxRef = useRef(currentPageIdx);
  const [penLock, setPenLock] = useState(false);
  const isVertical = scrollDirection !== 'horizontal';
  const isVerticalRef = useRef(isVertical);
  isVerticalRef.current = isVertical;

  currentPageIdxRef.current = currentPageIdx;

  /*
   * Zoom de toute la scène (ticket .scratch/zoom-scene) : la colonne de pages,
   * marges et espaces compris, prend `zoom × 100 %` de la largeur ; plus étroite,
   * elle est centrée ; plus large, on défile dans les deux sens. Pendant un geste,
   * la mise en page reste figée (`frozen`) et la colonne est agrandie comme une
   * image (caméra) ; à la fin, elle est redessinée nette au nouveau zoom.
   */
  const [frozen, setFrozen] = useState(null); // zoom figé pendant un geste
  const layoutZoom = frozen ?? writeZoom;
  const cameraRef = useRef(null);
  // Largeur de la zone des pages : chaque feuille reçoit sa largeur exacte (zone × zoom).
  const [areaW, setAreaW] = useState(0);
  const sceneRef = useRef(null);
  // Position de défilement à jour (lue avant qu'un changement de zoom ne la borne).
  const scrollStateRef = useRef({ left: 0, top: 0, zoom: writeZoom });
  // Point à garder sous le pointeur (ou les doigts) au prochain changement de zoom.
  const focalRef = useRef(null);
  // Geste de zoom en cours : la page visible n'est pas recalculée (la caméra fausse les positions).
  const gestureActiveRef = useRef(false);
  // Page devenue courante parce qu'on y est déjà (défilement, stylet) : on ne s'y recale pas.
  const followedPageRef = useRef(false);

  // Page entière : la hauteur d'une page à 100 % comparée à la place disponible.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !onWholePageZoomChange) return undefined;
    const update = () => {
      const padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
      const availH = el.clientHeight - padTop - 24;
      const pageH100 = el.clientWidth * (PAGE_H / PAGE_W);
      if (availH > 0 && pageH100 > 0) {
        onWholePageZoomChange(Math.round(Math.min(1, availH / pageH100) * 1000) / 1000);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onWholePageZoomChange, topInset]);

  /** Coin haut-gauche de la colonne dans le contenu défilant, au zoom z. */
  const columnOrigin = (el, z) => {
    const padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
    return { x: Math.max(0, (el.clientWidth * (1 - z)) / 2), y: padTop };
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const save = () => {
      scrollStateRef.current = { left: el.scrollLeft, top: el.scrollTop, zoom: scrollStateRef.current.zoom };
    };
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const update = () => setAreaW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Nouveau zoom : le point visé (pointeur, doigts, ou centre de l'écran) reste à sa place.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const prev = scrollStateRef.current;
    const z0 = prev.zoom;
    const z1 = layoutZoom;
    if (Math.abs(z1 - z0) < 1e-4) return;
    const f = focalRef.current || { x: el.clientWidth / 2, y: el.clientHeight / 2, z: z0 };
    focalRef.current = null;
    // Point de la colonne (à son zoom) sous le point visé, avant le changement.
    const o0 = columnOrigin(el, f.z ?? z0);
    const u = (f.colX ?? prev.left + f.x - o0.x) / (f.z ?? z0);
    const v = (f.colY ?? prev.top + f.y - o0.y) / (f.z ?? z0);
    const o1 = columnOrigin(el, z1);
    el.scrollLeft = o1.x + u * z1 - f.x;
    el.scrollTop = o1.y + v * z1 - f.y;
    scrollStateRef.current = { left: el.scrollLeft, top: el.scrollTop, zoom: z1 };
  }, [layoutZoom]);

  sceneRef.current = { writeZoom, minZoom, onWriteZoomChange, columnOrigin };

  /* ── Pincement (écran tactile) et Ctrl + molette (souris, pavé tactile) ── */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(sceneRef.current.minZoom, z));
    const local = (cx, cy) => {
      const r = el.getBoundingClientRect();
      return { x: cx - r.left, y: cy - r.top };
    };
    let gesture = null; // { z0, f0 (écran), c0 (colonne), s }
    let wheelTimer = 0;

    const begin = (f) => {
      const sc = sceneRef.current;
      const o = sc.columnOrigin(el, sc.writeZoom);
      gesture = {
        z0: sc.writeZoom,
        f0: f,
        c0: { x: el.scrollLeft + f.x - o.x, y: el.scrollTop + f.y - o.y },
        z: sc.writeZoom,
        f,
      };
      gestureActiveRef.current = true;
      setFrozen(sc.writeZoom);
    };
    const update = (z, f) => {
      const g = gesture;
      g.z = z;
      g.f = f;
      const s = z / g.z0;
      // Dans la colonne : p ↦ (point visé) + (p − c0)·s ; le point sous le pointeur y reste.
      const o = sceneRef.current.columnOrigin(el, g.z0);
      const fx = el.scrollLeft + f.x - o.x;
      const fy = el.scrollTop + f.y - o.y;
      const cam = cameraRef.current;
      if (cam) cam.style.transform = `translate(${fx - g.c0.x * s}px, ${fy - g.c0.y * s}px) scale(${s})`;
      if (Math.abs(z - sceneRef.current.writeZoom) > 0.001) sceneRef.current.onWriteZoomChange?.(z);
    };
    const finish = () => {
      const g = gesture;
      gesture = null;
      gestureActiveRef.current = false;
      if (!g) return;
      // Le point de la colonne c0 (au zoom z0) doit finir sous le pointeur f.
      focalRef.current = { x: g.f.x, y: g.f.y, colX: g.c0.x, colY: g.c0.y, z: g.z0 };
      scrollStateRef.current = { ...scrollStateRef.current, zoom: g.z0 };
      setFrozen(null);
      sceneRef.current.onWriteZoomChange?.(g.z);
      // Même zoom qu'avant : rien ne change, on efface juste l'image agrandie.
      if (Math.abs(g.z - g.z0) < 1e-4 && cameraRef.current) cameraRef.current.style.transform = '';
    };

    const onInstrument = (t) => Boolean(t?.target?.closest?.('[data-instrument]'));
    const midpoint = (t) => local((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    let pinchDist0 = 0;
    const tStart = (e) => {
      if (e.touches.length !== 2 || gesture) return;
      if ([...e.touches].some(onInstrument) || isPenSessionActive()) return;
      if (!sceneRef.current.onWriteZoomChange) return;
      pinchDist0 = Math.max(1, pinchDistance(e.touches));
      begin(midpoint(e.touches));
    };
    const tMove = (e) => {
      if (!gesture || e.touches.length !== 2) return;
      e.preventDefault();
      update(clampZoom((gesture.z0 * pinchDistance(e.touches)) / pinchDist0), midpoint(e.touches));
    };
    const tEnd = (e) => {
      if (gesture && e.touches.length < 2 && !wheelTimer) finish();
    };
    const wheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!sceneRef.current.onWriteZoomChange) return;
      const f = local(e.clientX, e.clientY);
      if (!gesture) begin(f);
      update(clampZoom(gesture.z * wheelZoomFactor(e)), f);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelTimer = 0;
        finish();
      }, WHEEL_SETTLE_MS);
    };

    el.addEventListener('touchstart', tStart, { passive: true });
    el.addEventListener('touchmove', tMove, { passive: false });
    el.addEventListener('touchend', tEnd, { passive: true });
    el.addEventListener('touchcancel', tEnd, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false, capture: true });
    return () => {
      clearTimeout(wheelTimer);
      el.removeEventListener('touchstart', tStart);
      el.removeEventListener('touchmove', tMove);
      el.removeEventListener('touchend', tEnd);
      el.removeEventListener('touchcancel', tEnd);
      el.removeEventListener('wheel', wheel, { capture: true });
    };
  }, []);

  // Fin du geste : la mise en page nette remplace l'image agrandie, sans clignotement.
  useLayoutEffect(() => {
    if (frozen == null && cameraRef.current) cameraRef.current.style.transform = '';
  }, [frozen]);

  const scrollToPage = useCallback((idx, smooth = true) => {
    const el = pageRefs.current[idx];
    const root = scrollRef.current;
    if (!el || !root) return;
    // Ne défile que la zone des pages : scrollIntoView défilait aussi les parents
    // en overflow: hidden (l'éditeur entier remontait de quelques pixels).
    const elRect = el.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const style = getComputedStyle(root);
    const behavior = smooth ? 'smooth' : 'instant';
    if (isVerticalRef.current) {
      const top = root.scrollTop + elRect.top - rootRect.top - (parseFloat(style.paddingTop) || 0);
      root.scrollTo({ top, behavior });
    } else {
      root.scrollTo({ left: root.scrollLeft + elRect.left - rootRect.left, behavior });
    }
  }, []);

  useEffect(() => {
    onRegisterScrollToPage?.(scrollToPage);
  }, [onRegisterScrollToPage, scrollToPage]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !penLock) return;
    const blockTouch = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    root.addEventListener('touchmove', blockTouch, { passive: false, capture: true });
    root.addEventListener('touchstart', blockTouch, { passive: false, capture: true });
    return () => {
      root.removeEventListener('touchmove', blockTouch, { capture: true });
      root.removeEventListener('touchstart', blockTouch, { capture: true });
    };
  }, [penLock]);

  const syncPageFromViewport = useCallback(() => {
    const root = scrollRef.current;
    if (!root || scrollSyncRef.current || !scrollSyncReadyRef.current || gestureActiveRef.current) return;

    const bestIdx = pickVisiblePageIndex(root, pageRefs.current, isVertical);
    if (bestIdx !== currentPageIdxRef.current) {
      scrollSyncRef.current = true;
      // La colonne entière est zoomée : changer de page garde le zoom, et on reste où l'on est.
      followedPageRef.current = true;
      onPageChange(bestIdx);
      requestAnimationFrame(() => {
        scrollSyncRef.current = false;
      });
    }
  }, [isVertical, onPageChange]);

  useEffect(() => {
    scrollSyncReadyRef.current = false;
    if (!pages.length) return undefined;

    let cancelled = false;
    let smoothTimer = null;
    const restore = () => {
      if (cancelled) return;
      if (followedPageRef.current) {
        // On y est déjà : pas de recalage sur le haut de la page.
        followedPageRef.current = false;
        scrollSyncReadyRef.current = true;
        return;
      }
      const smooth = smoothNextRestoreRef.current;
      smoothNextRestoreRef.current = false;
      scrollToPage(currentPageIdx, smooth);
      if (smooth) {
        // Glissement animé vers la nouvelle page : la détection de la page visible
        // attend la fin, sinon elle ramènerait l'affichage à la page précédente.
        smoothTimer = setTimeout(() => {
          if (!cancelled) scrollSyncReadyRef.current = true;
        }, SMOOTH_SCROLL_MS);
        return;
      }
      requestAnimationFrame(() => {
        if (!cancelled) scrollSyncReadyRef.current = true;
      });
    };
    requestAnimationFrame(() => requestAnimationFrame(restore));

    return () => {
      cancelled = true;
      clearTimeout(smoothTimer);
      scrollSyncReadyRef.current = false;
    };
  }, [notebook?.id, pages.length, currentPageIdx, scrollToPage]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;

    // Le défilement ne crée jamais de page : seul le tirage au-delà du bas le fait.
    const onScroll = () => syncPageFromViewport();

    root.addEventListener('scroll', onScroll, { passive: true });

    const observer = new IntersectionObserver(
      () => syncPageFromViewport(),
      { root, threshold: [0, 0.15, 0.35, 0.5, 0.65, 0.85, 1] }
    );

    pageRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => {
      root.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [pages, syncPageFromViewport]);

  const { shift, progress, armed } = usePullToAddPage(scrollRef, {
    enabled: Boolean(autoAddPage),
    vertical: isVertical,
    blocked: penLock || writeZoom > 1.01,
    onAdd: () => {
      const last = pages[pages.length - 1];
      smoothNextRestoreRef.current = true;
      onAutoAddPage(last?.template || notebook.pageTemplate);
    },
  });

  return (
    <div className="relative flex-1 flex flex-col min-h-0 min-w-0">
    <div
      ref={scrollRef}
      data-reach-bounds
      className={`flex-1 thin-scroll bg-ui-canvas ${
        layoutZoom > 1.001
          ? 'overflow-auto'
          : isVertical
            ? 'overflow-y-auto overflow-x-hidden'
            : 'overflow-x-auto overflow-y-hidden'
      }`}
      style={{
        touchAction: penLock ? 'none' : layoutZoom > 1.001 ? 'pan-x pan-y' : isVertical ? 'pan-y' : 'pan-x',
        overflow: penLock ? 'hidden' : undefined,
        overscrollBehavior: 'contain',
        // Les barres translucides sont posées par-dessus : la page commence
        // dessous et défile sous elles (le contenu reste visible dans le padding).
        paddingTop: topInset,
        // « Aller à la page » (scrollIntoView) s'arrête sous les barres.
        scrollPaddingTop: topInset,
      }}
    >
      {/* Caméra : pendant un geste, toute la colonne est agrandie d'un bloc. */}
      <div
        ref={cameraRef}
        style={{
          transformOrigin: '0 0',
          width: `${layoutZoom * 100}%`,
          marginInline: layoutZoom < 1 ? 'auto' : undefined,
          height: isVertical ? undefined : '100%',
        }}
      >
      <motion.div
        className={`w-full min-w-0 px-0 ${
          isVertical ? 'flex flex-col items-stretch' : 'flex flex-row items-start h-full'
        }`}
        style={{
          // Espaces et marges grossissent avec la scène ; dézoomée, ils restent lisibles (8 px au moins).
          gap: GAP * Math.max(0.5, layoutZoom),
          paddingTop: COLUMN_PAD * Math.max(0.5, layoutZoom),
          paddingBottom: COLUMN_PAD * Math.max(0.5, layoutZoom),
          ...(isVertical ? { y: shift } : { x: shift }),
        }}
      >
        {pages.map((page, idx) => (
          <div
            key={page.id}
            ref={(el) => {
              pageRefs.current[idx] = el;
            }}
            data-page-idx={idx}
            className="shrink-0 w-full min-w-0"
          >
            <PageSheet
              page={page}
              displayWidth={areaW * layoutZoom}
              tool={tool}
              color={color}
              thickness={thickness}
              onChange={(patch) => onPageUpdate(page.id, patch)}
              pushUndo={(snap) => pushUndo(page.id, snap)}
              isActive={idx === currentPageIdx}
              // La colonne entière est zoomée : chaque page la remplit, sans zoom interne.
              writeZoom={1}
              writePan={NO_PAN}
              paperZoom={layoutZoom}
              panBothAxes={layoutZoom > 1.001}
              stylusOnly={stylusOnly}
              pageSyncRevision={pageSyncRevision}
              scrollDirection={scrollDirection}
              onPenActiveChange={setPenLock}
              penLock={penLock}
              onRequestActivate={() => {
                if (idx === currentPageIdxRef.current) return;
                followedPageRef.current = true; // le stylet écrit déjà dessus : ne pas défiler
                onPageChange(idx);
              }}
            />
          </div>
        ))}
      </motion.div>
      </div>
    </div>
    {autoAddPage ? <PullToAddIndicator progress={progress} shift={shift} armed={armed} vertical={isVertical} /> : null}
    </div>
  );
};

export default PdfDocumentView;
