import React, { useRef, useEffect, useLayoutEffect, useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import PageSheet from './PageSheet';
import PullToAddIndicator from './editor/PullToAddIndicator';
import { usePullToAddPage } from '../hooks/usePullToAddPage';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import { MAX_ZOOM } from './NoteCanvas';
import { useMarginZoom } from '../lib/useMarginZoom';

const GAP = 16;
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
  writePan = { x: 0, y: 0 },
  onWritePanChange,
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
  const writeZoomRef = useRef(writeZoom);
  const [penLock, setPenLock] = useState(false);
  const isVertical = scrollDirection !== 'horizontal';
  const isVerticalRef = useRef(isVertical);
  isVerticalRef.current = isVertical;

  currentPageIdxRef.current = currentPageIdx;
  writeZoomRef.current = writeZoom;

  /* ── Dézoom (ticket .scratch/dezoom) : la colonne de pages rapetisse, centrée. ── */
  const dz = Math.min(1, writeZoom);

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

  // On garde le même endroit au centre de l'écran quand la colonne change de taille.
  const anchorRef = useRef(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const save = () => {
      const v = isVerticalRef.current;
      const pos = v ? el.scrollTop + el.clientHeight / 2 : el.scrollLeft + el.clientWidth / 2;
      const size = v ? el.scrollHeight : el.scrollWidth;
      anchorRef.current = size > 0 ? pos / size : null;
    };
    save();
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, []);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const a = anchorRef.current;
    if (!el || a == null) return;
    if (isVerticalRef.current) el.scrollTop = a * el.scrollHeight - el.clientHeight / 2;
    else el.scrollLeft = a * el.scrollWidth - el.clientWidth / 2;
  }, [dz]);

  useMarginZoom(scrollRef, {
    zoom: writeZoom,
    minZoom,
    maxZoom: MAX_ZOOM,
    onZoom: (z) => {
      onWriteZoomChange?.(z);
      if (z <= 1 || writeZoomRef.current <= 1) onWritePanChange?.({ x: 0, y: 0 });
    },
  });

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
    if (!root || scrollSyncRef.current || !scrollSyncReadyRef.current) return;

    const bestIdx = pickVisiblePageIndex(root, pageRefs.current, isVertical);
    if (bestIdx !== currentPageIdxRef.current) {
      scrollSyncRef.current = true;
      onPageChange(bestIdx, {
        resetZoom: writeZoomRef.current > 1.01,
      });
      requestAnimationFrame(() => {
        scrollSyncRef.current = false;
      });
    }
  }, [isVertical, onPageChange]);

  const handleScrollChain = useCallback(
    (dx, dy) => {
      const root = scrollRef.current;
      if (!root) return;
      if (isVertical) root.scrollTop -= dy;
      else root.scrollLeft -= dx;
      syncPageFromViewport();
    },
    [isVertical, syncPageFromViewport]
  );

  useEffect(() => {
    scrollSyncReadyRef.current = false;
    if (!pages.length) return undefined;

    let cancelled = false;
    let smoothTimer = null;
    const restore = () => {
      if (cancelled) return;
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
        isVertical ? 'overflow-y-auto overflow-x-hidden' : 'overflow-x-auto overflow-y-hidden'
      }`}
      style={{
        touchAction: penLock ? 'none' : isVertical ? 'pan-y' : 'pan-x',
        overflow: penLock ? 'hidden' : undefined,
        overscrollBehavior: 'contain',
        // Les barres translucides sont posées par-dessus : la page commence
        // dessous et défile sous elles (le contenu reste visible dans le padding).
        paddingTop: topInset,
        // « Aller à la page » (scrollIntoView) s'arrête sous les barres.
        scrollPaddingTop: topInset,
      }}
    >
      <motion.div
        className={`w-full min-w-0 py-2 px-0 sm:py-3 ${
          isVertical ? 'flex flex-col items-stretch' : 'flex flex-row items-start h-full'
        }`}
        style={{
          gap: GAP,
          ...(isVertical ? { y: shift } : { x: shift }),
          ...(dz < 1 ? { width: `${dz * 100}%`, marginInline: 'auto' } : null),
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
              displayWidth={0}
              tool={tool}
              color={color}
              thickness={thickness}
              onChange={(patch) => onPageUpdate(page.id, patch)}
              pushUndo={(snap) => pushUndo(page.id, snap)}
              isActive={idx === currentPageIdx}
              writeZoom={idx === currentPageIdx ? writeZoom : 1}
              minZoom={minZoom}
              writePan={idx === currentPageIdx ? writePan : { x: 0, y: 0 }}
              onWritePanChange={idx === currentPageIdx ? onWritePanChange : undefined}
              onWriteZoomChange={idx === currentPageIdx ? onWriteZoomChange : undefined}
              stylusOnly={stylusOnly}
              pageSyncRevision={pageSyncRevision}
              scrollDirection={scrollDirection}
              onPenActiveChange={setPenLock}
              penLock={penLock}
              onRequestActivate={() => {
                if (idx !== currentPageIdxRef.current) onPageChange(idx);
              }}
              onScrollChain={idx === currentPageIdx ? handleScrollChain : undefined}
            />
          </div>
        ))}
      </motion.div>
    </div>
    {autoAddPage ? <PullToAddIndicator progress={progress} shift={shift} armed={armed} vertical={isVertical} /> : null}
    </div>
  );
};

export default PdfDocumentView;
