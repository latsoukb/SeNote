import React, { useRef, useLayoutEffect, useState, useCallback, useEffect, useContext } from 'react';
import { makeId } from '../lib/id';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import { getPageBackground, getPaperZoomStyle } from '../lib/pageTemplates';
import { isDarkPaper, paperColor } from '../lib/paper';
import { usePageImageSrc } from '../lib/pageImages';
import {
  snapToInstruments,
  instrumentEdgeKey,
  setSquareCorner,
  guidedPolyline,
  PROTRACTOR_CURVE_KEY,
  projectOnProtractorCurve,
  protractorArcShape,
} from '../lib/instrumentSnap';
import { arcPoints, shapeStrokeAt, shapeToPoints } from '../lib/shapeGeometry';
import ShapeEditor from './ShapeEditor';
import {
  eraseStrokes,
  eraseTextBoxes,
  eraseInstruments,
  isScribbleGesture,
  isCrossOut,
  scratchOut,
} from '../lib/eraser';
import { recognizeShape } from '../lib/shapeRecognizer';
import {
  lassoSelect,
  selectionCount,
  selectionBounds,
  clampMove,
  moveSelection,
  deleteSelection,
  recolorSelection,
  copySelection,
  writingStrokes,
} from '../lib/lasso';
import LassoSelection, { LassoContext } from './LassoSelection';
import { toast } from 'sonner';
import { useSettings } from '../context/SettingsContext';
import { isPublicEdition } from '../lib/edition';
import TextBox from './TextBox';
import { liveStroke, liveStrokeEnd, liveText, useLiveTexts } from '../lib/collab/live';
import { paintStroke } from '../lib/paintStroke';
import { PageObjectsOverlay, PageUnderlay } from './PageObjects';
import TextBoxToolbar from './TextBoxToolbar';
import GeometryInstruments from './GeometryInstruments';
import {
  canDrawWithPointer,
  shouldIgnoreDrawPointer,
  isPalmTouch,
  isFingerPointer,
  beginPenSession,
  endPenSession,
  isPenSessionActive,
  isPenBusy,
} from '../lib/pointerInput';
import {
  getCoalescedPointerEvents,
  shouldAddPoint,
  pressureWidth,
  clampPan,
  focalPan,
  getPanEdgeOverflow,
} from '../lib/inkEngine';
import { strokeToSvgPath } from '../lib/strokeSvg';
import { createInkSignal, isVariableStroke, roundPoint, variableStrokePath } from '../lib/inkOutline';
import { markPressureSeen, strokePenFor, usePenStyle } from '../lib/penStyle';
import { dashPattern, lineWidthOf } from '../lib/lineStyle';
import InkSvgLayer from './InkSvgLayer';
import PageMarks from './PageMarks';
import { MAX_ZOOM } from './NoteCanvas';
import InstrumentReach from './InstrumentReach';
import { wheelZoomFactor } from '../lib/zoomRange';
import { capture, release } from '../lib/pointer';

/** Heure (horloge du monde) d'un contact : sert à mesurer le délai vu par les autres. */
const eventTime = (e) => {
  const at = performance.timeOrigin + (e?.timeStamp || 0);
  return e?.timeStamp && Math.abs(Date.now() - at) < 5000 ? at : Date.now();
};

const PageSheet = ({
  page,
  displayWidth,
  tool,
  color,
  thickness,
  onChange,
  pushUndo,
  isActive,
  writeZoom = 1,
  writePan = { x: 0, y: 0 },
  onWritePanChange,
  onWriteZoomChange,
  stylusOnly = true,
  pageSyncRevision = 0,
  scrollDirection = 'vertical',
  /** La vue défile dans les deux sens (colonne zoomée sur le web) : le doigt aussi. */
  panBothAxes = false,
  onPenActiveChange,
  penLock = false,
  onRequestActivate,
  onScrollChain,
  /** Zoom minimum (sous 1 : dézoom, la vue parente rapetisse la page). */
  minZoom = 1,
  /** Zoom de toute la scène (tablette) : la vue agrandit la feuille elle-même ; ici, le grain du papier suit. */
  paperZoom,
}) => {
  const pointerLayerRef = useRef(null);
  const livePathRef = useRef(null);
  const dark = isDarkPaper(page);
  // Plume, Pinceau : réglages du stylo et signal (pression ou vitesse) du trait en cours.
  const penStyle = usePenStyle();
  // Tirets ou pointillés (édition publique, stylo et compas) : `dash` enregistré dans le trait.
  const penDash = isPublicEdition() && penStyle.line !== 'solid' ? { dash: penStyle.line } : null;
  const inkSignalRef = useRef(null);
  const [inkVersion, setInkVersion] = useState(0);
  const [eraserRing, setEraserRing] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const currentStrokeRef = useRef(null);
  const instrumentStartRef = useRef(null);
  const instrumentEdgeRef = useRef(null);
  /** Coins déjà tournés le long de l'équerre (le trait continue sans lever le stylet). */
  const instrumentCornersRef = useRef([]);
  /** Angle de départ (degrés du rapporteur) d'un trait accroché au bord courbe. */
  const curveStartRef = useRef(null);
  const [editingTextId, setEditingTextId] = useState(null);
  const [selectedTextId, setSelectedTextId] = useState(null);
  const [selectedObjectId, setSelectedObjectId] = useState(null);
  // Lasso : contour en cours, ce qu'il a attrapé, et le glissement de la sélection.
  const [selection, setSelection] = useState(null);
  const [dragBy, setDragBy] = useState(null);
  const lassoRef = useRef(null);
  const lassoPathRef = useRef(null);
  const outsideTapRef = useRef(null);
  const cancelDragRef = useRef(null);
  const { onTranscribe, focusText } = useContext(LassoContext);
  const [dragFrame, setDragFrame] = useState(0);
  const eraserPathRef = useRef([]);
  const strokesRef = useRef(page.strokes || []);
  const liveStrokesRef = useRef(null);
  const writtenAtRef = useRef(null); // heure du contact le plus ancien pas encore diffusé
  const liveEraseRef = useRef(null);
  const liveTextBoxesRef = useRef(null);
  const liveInstrumentsRef = useRef(null);
  const [erasePreview, setErasePreview] = useState(null);
  const rafRef = useRef(null);
  const pageIdRef = useRef(page.id);
  const lastSyncRevRef = useRef(pageSyncRevision);
  const textTapRef = useRef(null);
  const viewportRef = useRef(null);
  const [layoutWidth, setLayoutWidth] = useState(displayWidth);
  const pinchRef = useRef(null);
  const instrumentTouchRef = useRef(false);
  const touchPanRef = useRef(null);
  const activeTouchCountRef = useRef(0);
  const isDrawingRef = useRef(false);
  /** Pointeur du trait en cours : les autres contacts (paume, doigt) ne le touchent pas. */
  const drawPointerRef = useRef(null);
  /** Traits de la page au début du geste : s'ils changent en route (synchro), on repart d'eux. */
  const startPropRef = useRef(null);
  const isPanningRef = useRef(false);
  const cancelDrawRef = useRef(() => {});
  const writeZoomRef = useRef(writeZoom);
  const writePanRef = useRef(writePan);
  const onZoomRef = useRef(onWriteZoomChange);
  const minZoomRef = useRef(minZoom);
  minZoomRef.current = minZoom;
  const onPanRef = useRef(onWritePanChange);
  const stylusOnlyRef = useRef(stylusOnly);
  const penPointerRef = useRef(false);
  const onScrollChainRef = useRef(onScrollChain);
  const scrollDirRef = useRef(scrollDirection);
  onScrollChainRef.current = onScrollChain;
  scrollDirRef.current = scrollDirection;
  writeZoomRef.current = writeZoom;
  writePanRef.current = writePan;
  stylusOnlyRef.current = stylusOnly;
  onZoomRef.current = onWriteZoomChange;
  onPanRef.current = onWritePanChange;

  // Gribouiller pour effacer (édition publique) ; formes nettes quand le stylet s'arrête (partout).
  const { settings: appSettings } = useSettings();
  const scribbleOn = isPublicEdition() && appSettings.scribbleErase !== false;
  const shapeSnapOn = appSettings.shapeSnap !== false;
  const [shapeId, setShapeId] = useState(null); // forme dont on montre les points
  const [shapeDrag, setShapeDrag] = useState(null); // la forme pendant qu'on tire un point
  const shapeTapRef = useRef(null);
  const pendingUndoRef = useRef(null);
  const holdTimerRef = useRef(null);
  const holdAnchorRef = useRef(null);
  const snappedRef = useRef(false);
  const clearHold = () => {
    clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  };

  const strokesDataChanged = (prop, local) => {
    if ((prop?.length ?? 0) !== (local?.length ?? 0)) return true;
    const localIds = new Set((local || []).map((s) => s.id));
    if ((prop || []).some((s) => !localIds.has(s.id))) return true;
    return prop.some((s, i) => {
      const l = local[i];
      if (!l || s.id !== l.id) return true;
      if ((s.points?.length ?? 0) !== (l.points?.length ?? 0)) return true;
      if (JSON.stringify(s.shape) !== JSON.stringify(l.shape)) return true;
      // Déplacé ou recoloré au lasso (ici ou par un autre appareil).
      if (s.color !== l.color || s.points?.[0]?.x !== l.points?.[0]?.x || s.points?.[0]?.y !== l.points?.[0]?.y) return true;
      return false;
    });
  };

  const cloneUndoSnapshot = useCallback(
    () => ({
      // Un trait enregistré n'est jamais modifié : copier la liste suffit (page pleine : pas de blocage).
      strokes: [...(strokesRef.current || [])],
      textBoxes: (page.textBoxes || []).map((t) => ({ ...t })),
      instruments: (page.instruments || []).map((i) => ({ ...i })),
      images: (page.images || []).map((i) => ({ ...i })),
      masks: (page.masks || []).map((m) => ({ ...m })),
    }),
    [page.textBoxes, page.instruments, page.images, page.masks]
  );

  const applyStrokesFromProps = useCallback(() => {
    strokesRef.current = (page.strokes || []).map((s) => ({
      ...s,
      points: s.points ? [...s.points] : s.points,
      shape: s.shape ? { ...s.shape } : s.shape,
    }));
    setInkVersion((v) => v + 1);
  }, [page.strokes]);

  // Traits déjà reçus du cahier : l'un d'eux qui disparaît a été effacé (ici ou chez un autre), ce n'est
  // pas un trait tout juste écrit qui attend d'être enregistré.
  const savedIdsRef = useRef(new Set());
  const syncStrokesFromProps = useCallback(() => {
    (page.strokes || []).forEach((s) => s.id && savedIdsRef.current.add(s.id));
    if (isDrawing || liveStrokesRef.current || currentStrokeRef.current) return false;
    const prop = page.strokes || [];
    const local = strokesRef.current || [];
    const pendingAppend =
      local.length > prop.length &&
      prop.every((s, i) => local[i]?.id === s.id) &&
      local.slice(prop.length).every((s) => !savedIdsRef.current.has(s.id));
    if (strokesDataChanged(prop, local) && !pendingAppend) {
      applyStrokesFromProps();
      return true;
    }
    return false;
  }, [page.strokes, isDrawing, applyStrokesFromProps]);

  useEffect(() => {
    if (page.id !== pageIdRef.current) {
      strokesRef.current = page.strokes || [];
      pageIdRef.current = page.id;
      setInkVersion((v) => v + 1);
    }
  }, [page.id, page.strokes]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    let rafId = 0;
    const update = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const w = el.clientWidth;
        if (w > 0) setLayoutWidth(w);
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    if (displayWidth > 0) setLayoutWidth(displayWidth);
  }, [displayWidth]);

  useEffect(() => {
    if (!isActive || !onWritePanChange || writeZoom <= 1) return;
    const el = viewportRef.current;
    if (!el) return;
    const clamped = clampPan(writePan, writeZoom, el.clientWidth, el.clientHeight);
    if (clamped.x !== writePan.x || clamped.y !== writePan.y) {
      onWritePanChange(clamped);
    }
  }, [writeZoom, writePan, isActive, onWritePanChange]);

  useEffect(() => {
    if (!isActive) return;
    const el = viewportRef.current;
    if (!el) return;

    const applyZoom = (newZoom, clientX, clientY, fromPinch) => {
      const onZoom = onZoomRef.current;
      const onPan = onPanRef.current;
      if (!onZoom) return;

      const clampedZoom = Math.min(MAX_ZOOM, Math.max(minZoomRef.current, newZoom));
      if (clampedZoom <= 1) {
        if (fromPinch && pinchRef.current) pinchRef.current.lastZoom = clampedZoom;
        onZoom(clampedZoom);
        onPan?.({ x: 0, y: 0 });
        return;
      }

      const rect = el.getBoundingClientRect();
      const focalX = clientX - rect.left;
      const focalY = clientY - rect.top;
      // Depuis le dézoom, la page reprend sa taille normale : on part de 100 %, sans décalage.
      const fromZoom =
        fromPinch && pinchRef.current ? pinchRef.current.lastZoom : writeZoomRef.current;
      const prevZoom = Math.max(1, fromZoom);
      const prevPan =
        fromZoom < 1
          ? { x: 0, y: 0 }
          : fromPinch && pinchRef.current
            ? pinchRef.current.pan
            : writePanRef.current;
      const rawPan = focalPan(focalX, focalY, prevPan, prevZoom, clampedZoom);
      const newPan = clampPan(rawPan, clampedZoom, rect.width, rect.height);

      if (fromPinch && pinchRef.current) {
        pinchRef.current.lastZoom = clampedZoom;
        pinchRef.current.pan = newPan;
      }
      onZoom(clampedZoom);
      onPan?.(newPan);
    };

    // Doigts posés sur un instrument : c'est l'instrument qui les gère (déplacer, pivoter),
    // ni pincement ni déplacement de la page.
    const onInstrument = (t) => Boolean(t.target?.closest?.('[data-instrument]'));
    const onTouchStart = (e) => {
      // Un doigt sur la sélection la déplace : la page ne bouge pas avec.
      if (e.touches.length === 1 && e.target?.closest?.('[data-lasso-box], [data-shape-handle], [data-text-grab]')) return;
      if (instrumentTouchRef.current || [...e.touches].some(onInstrument)) {
        instrumentTouchRef.current = true;
        return;
      }
      activeTouchCountRef.current = e.touches.length;
      // Stylet posé : la paume ne coupe pas le trait, ne déplace et ne zoome rien.
      if (isPenSessionActive()) {
        e.preventDefault();
        return;
      }
      if (e.touches.length >= 2) {
        cancelDrawRef.current?.();
      }
      if (isPenBusy()) return;
      if (e.touches.length === 2) {
        touchPanRef.current = null;
        const [t0, t1] = e.touches;
        pinchRef.current = {
          dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
          zoom: writeZoomRef.current,
          pan: { ...writePanRef.current },
          lastZoom: writeZoomRef.current,
        };
        return;
      }
      if (
        e.touches.length === 1 &&
        writeZoomRef.current > 1.01 &&
        onPanRef.current &&
        !isPenSessionActive()
      ) {
        const t = e.touches[0];
        touchPanRef.current = {
          x: t.clientX,
          y: t.clientY,
          panX: writePanRef.current.x,
          panY: writePanRef.current.y,
        };
      }
    };

    const onTouchMove = (e) => {
      if (instrumentTouchRef.current) return;
      if (isPenSessionActive()) {
        e.preventDefault();
        return;
      }
      if (e.touches.length === 1 && touchPanRef.current && writeZoomRef.current > 1.01) {
        e.preventDefault();
        const t = e.touches[0];
        const dx = t.clientX - touchPanRef.current.x;
        const dy = t.clientY - touchPanRef.current.y;
        const vertical = scrollDirRef.current !== 'horizontal';
        const pan = writePanRef.current;
        const zoom = writeZoomRef.current;
        const w = el.clientWidth;
        const h = el.clientHeight;
        const raw = {
          x: touchPanRef.current.panX + dx,
          y: touchPanRef.current.panY + dy,
        };
        const next = clampPan(raw, zoom, w, h);
        const unchanged =
          Math.abs(next.x - pan.x) < 0.5 && Math.abs(next.y - pan.y) < 0.5;
        if (unchanged && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
          const overflow = getPanEdgeOverflow(pan, zoom, w, h, dx, dy, vertical);
          if (overflow && onScrollChainRef.current) {
            onScrollChainRef.current(dx, dy);
            touchPanRef.current = {
              x: t.clientX,
              y: t.clientY,
              panX: pan.x,
              panY: pan.y,
            };
            return;
          }
        }
        onPanRef.current?.(next);
        touchPanRef.current = {
          x: t.clientX,
          y: t.clientY,
          panX: next.x,
          panY: next.y,
        };
        return;
      }
      if (e.touches.length !== 2 || !pinchRef.current) return;
      e.preventDefault();
      touchPanRef.current = null;
      const [t0, t1] = e.touches;
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const ratio = dist / pinchRef.current.dist;
      const next = Math.min(
        MAX_ZOOM,
        Math.max(minZoomRef.current, pinchRef.current.zoom * ratio)
      );
      const cx = (t0.clientX + t1.clientX) / 2;
      const cy = (t0.clientY + t1.clientY) / 2;
      applyZoom(next, cx, cy, true);
    };

    const onTouchEnd = (e) => {
      if (instrumentTouchRef.current) {
        if (e.touches.length === 0) instrumentTouchRef.current = false;
        return;
      }
      activeTouchCountRef.current = e.touches.length;
      if (e.touches.length === 0) touchPanRef.current = null;
      if (e.touches.length < 2) pinchRef.current = null;
    };

    const wantsZoom = (e) => e.ctrlKey || e.metaKey || e.altKey;

    const onWheel = (e) => {
      if (writeZoomRef.current > 1.01 && onPanRef.current && !wantsZoom(e)) {
        e.preventDefault();
        e.stopPropagation();
        const pan = writePanRef.current;
        const zoom = writeZoomRef.current;
        const w = el.clientWidth;
        const h = el.clientHeight;
        const vertical = scrollDirRef.current !== 'horizontal';
        const raw = { x: pan.x - e.deltaX, y: pan.y - e.deltaY };
        const next = clampPan(raw, zoom, w, h);
        const unchanged =
          Math.abs(next.x - pan.x) < 0.5 && Math.abs(next.y - pan.y) < 0.5;
        if (unchanged && (Math.abs(e.deltaX) > 1 || Math.abs(e.deltaY) > 1)) {
          const overflow = getPanEdgeOverflow(
            pan,
            zoom,
            w,
            h,
            -e.deltaX,
            -e.deltaY,
            vertical
          );
          if (overflow && onScrollChainRef.current) {
            onScrollChainRef.current(-e.deltaX, -e.deltaY);
            return;
          }
        }
        onPanRef.current(next);
        return;
      }
      if (!wantsZoom(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const next = Math.min(
        MAX_ZOOM,
        Math.max(minZoomRef.current, writeZoomRef.current * wheelZoomFactor(e))
      );
      applyZoom(next, e.clientX, e.clientY, false);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, [isActive]);

  useEffect(() => {
    isPanningRef.current = isPanning;
  }, [isPanning]);

  useEffect(
    () => () => {
      if (penPointerRef.current) {
        penPointerRef.current = false;
        endPenSession();
        onPenActiveChange?.(false);
      }
    },
    [onPenActiveChange]
  );

  // Largeur fournie par la vue (zoom de la scène) : prise telle quelle, dans le même rendu,
  // pour que la hauteur suive sans attendre la mesure (sinon le défilement se borne à tort).
  const sheetWidth = displayWidth > 0 ? displayWidth : layoutWidth;
  const baseW = sheetWidth;
  const displayHeight = sheetWidth * (PAGE_H / PAGE_W);
  const scale = sheetWidth / PAGE_W;
  const instruments = erasePreview?.instruments ?? page.instruments ?? [];
  const liveTexts = useLiveTexts(page.id);
  const savedBoxes = erasePreview?.textBoxes ?? page.textBoxes ?? [];
  const liveBoxes = liveTexts.filter((b) => b.id !== editingTextId);
  const displayTextBoxes = liveBoxes.length
    ? [...savedBoxes.map((t) => liveBoxes.find((b) => b.id === t.id) || t), ...liveBoxes.filter((b) => !savedBoxes.some((t) => t.id === b.id))]
    : savedBoxes;
  const hasSnapInstruments = instruments.some(
    (i) => i.type === 'ruler' || i.type === 'setSquare' || i.type === 'protractor'
  );

  const eraserRadius = () => Math.max(10, thickness * 3.5);

  const getPosFromClient = (clientX, clientY, pressure = 0.5) => {
    const surface = pointerLayerRef.current;
    if (!surface) return { x: 0, y: 0, pressure };
    const rect = surface.getBoundingClientRect();
    let pos = {
      x: ((clientX - rect.left) / rect.width) * PAGE_W,
      y: ((clientY - rect.top) / rect.height) * PAGE_H,
      pressure,
    };
    if ((tool === 'pen' || tool === 'highlighter') && hasSnapInstruments) {
      pos = snapToInstruments(pos, instruments);
    }
    return pos;
  };

  const getPos = (e) => getPosFromClient(e.clientX, e.clientY, e.pressure > 0 ? e.pressure : 0.5);

  // Zone qui vient d'être transcrite : sélectionnée, prête à déplacer.
  useEffect(() => {
    if (!focusText || focusText.done || focusText.pageId !== page.id) return;
    focusText.done = true; // une seule fois : revenir sur la page ne resélectionne pas
    setSelectedTextId(focusText.id);
  }, [focusText, page.id]);

  const bumpInk = useCallback(() => setInkVersion((v) => v + 1), []);

  const updateLivePath = useCallback(() => {
    const el = livePathRef.current;
    const stroke = currentStrokeRef.current;
    liveStroke(pageIdRef.current, stroke, writtenAtRef.current); // vu en direct par les autres (cahier partagé)
    writtenAtRef.current = null;
    if (el) paintStroke(el, stroke, dark);
  }, [dark]);

  const scheduleRender = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (tool === 'eraser' && liveStrokesRef.current) {
        if (liveEraseRef.current) {
          liveStroke(pageIdRef.current, { ...liveEraseRef.current, points: eraserPathRef.current }, writtenAtRef.current);
          writtenAtRef.current = null;
        }
        bumpInk();
        const last = eraserPathRef.current[eraserPathRef.current.length - 1];
        if (last) {
          setEraserRing({ x: last.x, y: last.y, r: Math.max(10, thickness * 3.5) });
        }
      } else {
        updateLivePath();
      }
    });
  }, [tool, thickness, bumpInk, updateLivePath]);

  useLayoutEffect(() => {
    const forceFromUndo = pageSyncRevision !== lastSyncRevRef.current;
    if (forceFromUndo) {
      lastSyncRevRef.current = pageSyncRevision;
      if (!isDrawing && !liveStrokesRef.current && !currentStrokeRef.current) {
        applyStrokesFromProps();
      }
    } else {
      syncStrokesFromProps();
    }
    bumpInk();
  }, [
    bumpInk,
    syncStrokesFromProps,
    applyStrokesFromProps,
    page.id,
    page.strokes,
    pageSyncRevision,
    isActive,
    isDrawing,
    writeZoom,
    writePan.x,
    writePan.y,
  ]);

  const strokeList = strokesRef.current ?? page.strokes ?? [];
  void dragFrame;
  const selectedTextBox = (page.textBoxes || []).find((t) => t.id === selectedTextId);

  const commitStrokes = (next) => {
    strokesRef.current = next;
    onChange({ strokes: next });
    bumpInk();
  };

  const getTextBoxBounds = (t, pad = 12) => {
    if (t.words) return { x: t.x - pad, y: t.y - pad, w: t.width + pad * 2, h: t.height + pad * 2 };
    const w = t.width || Math.max(120, (t.text?.length || 1) * (t.size || 16) * 0.55 + 16);
    const lines = Math.max(1, (t.text || '').split('\n').length);
    const h = Math.max((t.size || 16) * 1.6, lines * (t.size || 16) * 1.4);
    return { x: t.x - pad, y: t.y - pad, w: w + pad * 2, h: h + pad * 2 };
  };

  const hitTestTextAt = (pos, pad = 12) => {
    const boxes = page.textBoxes || [];
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = getTextBoxBounds(boxes[i], pad);
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
        return boxes[i];
      }
    }
    return null;
  };

  const clampedPan = (pan) => {
    const el = viewportRef.current;
    if (!el || writeZoom <= 1) return { x: 0, y: 0 };
    return clampPan(pan, writeZoom, el.clientWidth, el.clientHeight);
  };

  const startPan = (e, target = e.currentTarget) => {
    if (!isActive || writeZoom <= 1 || !onWritePanChange) return;
    e.preventDefault();
    e.stopPropagation();
    touchPanRef.current = null;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: writePan.x, panY: writePan.y };
    capture(target, e.pointerId);
  };

  const setPenActive = (active, pointerType) => {
    if (pointerType !== 'pen') return;
    if (active && !penPointerRef.current) {
      penPointerRef.current = true;
      beginPenSession();
      onPenActiveChange?.(true);
    } else if (!active && penPointerRef.current) {
      penPointerRef.current = false;
      endPenSession();
      onPenActiveChange?.(false);
    }
  };

  // Le stylet écrit toujours, quoi que fassent les doigts.
  const isGestureBlockingDraw = (e) =>
    e?.pointerType !== 'pen' &&
    (activeTouchCountRef.current >= 2 || Boolean(pinchRef.current) || Boolean(touchPanRef.current));

  /** Marque le geste en cours tout de suite, sans attendre le rendu (évènements rapprochés ou rejoués). */
  const setDrawing = (on) => {
    isDrawingRef.current = on;
    if (!on) drawPointerRef.current = null;
    setIsDrawing(on);
  };

  const releaseDrawPointer = () => {
    const id = drawPointerRef.current?.id;
    if (id == null) return;
    try {
      release(pointerLayerRef.current, id);
    } catch {
      // Pointeur déjà levé.
    }
  };

  const cancelActiveDraw = (e) => {
    clearHold();
    cancelDragRef.current?.();
    if (lassoRef.current) {
      lassoRef.current = null;
      lassoPathRef.current?.setAttribute('d', '');
    }
    if (isPanningRef.current) {
      setIsPanning(false);
      release(e?.currentTarget, e.pointerId);
      setPenActive(false, e?.pointerType);
      return;
    }
    if (!isDrawingRef.current) return;

    const type = drawPointerRef.current?.type;
    releaseDrawPointer();
    setDrawing(false);
    setPenActive(false, type);

    if (tool === 'eraser') {
      liveStrokesRef.current = null;
      liveTextBoxesRef.current = null;
      liveInstrumentsRef.current = null;
      eraserPathRef.current = [];
      setErasePreview(null);
      setEraserRing(null);
      applyStrokesFromProps();
      bumpInk();
    }

    currentStrokeRef.current = null;
    liveStrokeEnd(null);
    instrumentStartRef.current = null;
    instrumentEdgeRef.current = null;
    instrumentCornersRef.current = [];
    curveStartRef.current = null;
    if (livePathRef.current) livePathRef.current.setAttribute('d', '');
  };
  cancelDrawRef.current = cancelActiveDraw;

  /** Trait accroché au bord courbe du rapporteur : un arc parfait, verrouillé, d'épaisseur régulière. */
  const followProtractorCurve = (pos) => {
    const pr = instruments.find((i) => i.type === 'protractor');
    const s = currentStrokeRef.current;
    if (!pr || !s || curveStartRef.current == null) return;
    const hit = projectOnProtractorCurve(pos, pr); // sans seuil : seul l'angle compte
    if (s.pen) {
      delete s.pen;
      s.thickness = pressureWidth(thickness, 0.5, 'pen');
    }
    s.shape = protractorArcShape(pr, curveStartRef.current, hit.deg);
    s.points = arcPoints(s.shape);
  };

  useEffect(() => {
    setSelection(null);
    setDragBy(null);
    setShapeId(null);
    setShapeDrag(null);
    setSelectedObjectId(null);
  }, [tool, page.id, isActive]);

  /**
   * Un appui (sans glisser) sur une forme nette montre ses points à saisir, au stylet comme au doigt.
   * Le doigt, qui n'écrit pas, peut appuyer dedans ; le stylet, sur son trait seulement.
   */
  const watchShapeTap = (e) => {
    shapeTapRef.current = null;
    if (!['pen', 'highlighter', 'lasso', 'select'].includes(tool)) return;
    const writes = e.pointerType !== 'touch' || !stylusOnly;
    const reach = (e.pointerType === 'touch' ? 24 : 14) / (scale * Math.max(1, isActive ? writeZoom : 1));
    const hit = shapeStrokeAt(strokesRef.current, getPosFromClient(e.clientX, e.clientY), reach, {
      inside: !writes || tool === 'select' || tool === 'lasso',
    });
    // Le stylet qui écrit ailleurs range les points tout de suite ; un doigt qui fait défiler les garde.
    if (!hit && !shapeId) return;
    if (!hit && writes) {
      setShapeId(null);
      return;
    }
    const tap = { id: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), travel: 0 };
    if (hit) shapeTapRef.current = tap;
    const track = (ev) => {
      if (ev.pointerId !== tap.id) return;
      tap.travel = Math.max(tap.travel, Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y));
    };
    const done = (ev) => {
      if (ev.pointerId !== tap.id) return;
      window.removeEventListener('pointermove', track);
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
      if (ev.type === 'pointerup' && isShapeTap(tap)) {
        if (hit) {
          onRequestActivate?.();
          setSelection(null);
        }
        setShapeId(hit?.id ?? null);
      } else if (writes) {
        setShapeId(null);
      }
    };
    window.addEventListener('pointermove', track);
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
  };
  const isShapeTap = (tap) => tap.travel <= 8 && Date.now() - tap.at < 500;

  /** Appelle `onTap` si ce contact n'est qu'un appui (ni trait, ni défilement). */
  const onTapOnly = (e, onTap) => {
    const tap = { id: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), travel: 0 };
    const move = (ev) => {
      if (ev.pointerId !== tap.id) return;
      tap.travel = Math.max(tap.travel, Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y));
    };
    const done = (ev) => {
      if (ev.pointerId !== tap.id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
      if (ev.type === 'pointerup' && isShapeTap(tap)) onTap();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
    return tap;
  };

  const createTextAt = (pos) => {
    const box = { id: makeId('t'), x: pos.x, y: pos.y, text: '', color, size: Math.max(16, thickness * 6), width: 200 };
    pushUndo(cloneUndoSnapshot());
    onChange({ textBoxes: [...(page.textBoxes || []), box] });
    setEditingTextId(box.id);
    setSelectedTextId(box.id);
  };

  /** Appui (stylet ou doigt, à l'identique) sur une zone de texte : elle est sélectionnée. */
  const watchTextTap = (e) => {
    if (!['pen', 'highlighter', 'select', 'text'].includes(tool)) return;
    const finger = e.pointerType === 'touch' && stylusOnly;
    const at = getPosFromClient(e.clientX, e.clientY);
    const hit = hitTestTextAt(at, 4);
    if (tool === 'text') {
      // Le stylet a son propre chemin ; le doigt fait pareil, sans gêner le défilement.
      if (finger && !hit && !isPenBusy()) {
        onTapOnly(e, () => {
          onRequestActivate?.();
          if (selectedTextId) {
            setSelectedTextId(null);
            setEditingTextId(null);
          } else createTextAt(at);
        });
      }
      return;
    }
    if (hit) {
      // Comme pour une forme : un appui sélectionne sans poser de point d'encre.
      const tap = onTapOnly(e, () => {
        onRequestActivate?.();
        setShapeId(null);
        setSelectedTextId(hit.id);
      });
      shapeTapRef.current = tap;
      const note = (ev) => {
        if (ev.pointerId === tap.id) tap.travel = Math.max(tap.travel, Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y));
      };
      window.addEventListener('pointermove', note);
      window.addEventListener('pointerup', () => window.removeEventListener('pointermove', note), { once: true });
      return;
    }
    if (!selectedTextId) return;
    const drop = () => {
      setSelectedTextId(null);
      setEditingTextId(null);
    };
    if (finger) onTapOnly(e, drop);
    else drop();
  };

  const startDraw = (e) => {
    writtenAtRef.current = eventTime(e);
    if (isPalmTouch(e)) return;
    // Un doigt qui ne dessine pas fait défiler ; s'il ne fait que toucher à côté, il désélectionne.
    if (tool === 'lasso' && selection && e.pointerType === 'touch' && !isPenSessionActive()) {
      outsideTapRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
    if (isGestureBlockingDraw(e)) return;
    watchShapeTap(e);
    watchTextTap(e);

    // Zoomé : doigt = pan/pinch uniquement (évite trait avant touchstart)
    if (stylusOnly && writeZoomRef.current > 1.01 && e.pointerType === 'touch') return;

    // Doigt / paume : scroll natif (même sur une page non « courante »)
    if (stylusOnly && shouldIgnoreDrawPointer(e, stylusOnly)) return;

    // Stylet sur une autre page visible → activation automatique
    if (!isActive) {
      if (!stylusOnly || !canDrawWithPointer(e, stylusOnly)) return;
      onRequestActivate?.();
    }

    if (tool === 'ruler' || tool === 'view' || tool === 'select') return; // 'view' : lecture seule ; 'select' : objets
    if (stylusOnly && !canDrawWithPointer(e, stylusOnly)) return;

    if (tool === 'text') {
      e.preventDefault();
      const pos = getPos(e);
      const hit = hitTestTextAt(pos);
      if (hit) {
        if (selectedTextId === hit.id) {
          setEditingTextId(hit.id);
        } else {
          setSelectedTextId(hit.id);
          setEditingTextId(null);
        }
      } else {
        textTapRef.current = { pos, x: e.clientX, y: e.clientY };
        setSelectedTextId(null);
        setEditingTextId(null);
      }
      return;
    }

    if (isDrawingRef.current) {
      // Un trait est en cours : seul un stylet le remplace. Levée perdue : le trait est gardé ;
      // doigt ou paume qui dessinait avant le stylet : abandonné.
      if (e.pointerType !== 'pen' && e.pointerId !== drawPointerRef.current?.id) return;
      if (drawPointerRef.current?.type === 'touch') cancelActiveDraw();
      else endDraw({ pointerId: drawPointerRef.current.id, pointerType: drawPointerRef.current.type });
    }
    if (e.pointerType === 'pen') {
      touchPanRef.current = null;
      pinchRef.current = null;
    }

    e.preventDefault();
    try {
      capture(pointerLayerRef.current, e.pointerId);
    } catch {
      // Trait rejoué (stylet posé sur une page voisine) : le stylet peut être déjà levé.
    }
    setPenActive(true, e.pointerType);
    drawPointerRef.current = { id: e.pointerId, type: e.pointerType };
    startPropRef.current = page.strokes;

    const pos = getPos(e);

    if (tool === 'lasso') {
      outsideTapRef.current = null;
      setSelection(null);
      lassoRef.current = [{ x: pos.x, y: pos.y }];
      setDrawing(true);
      return;
    }

    if (tool === 'eraser') {
      pushUndo(cloneUndoSnapshot());
      liveStrokesRef.current = [...(strokesRef.current || [])];
      liveTextBoxesRef.current = [...(page.textBoxes || [])];
      liveInstrumentsRef.current = [...(page.instruments || [])];
      eraserPathRef.current = [pos];
      liveEraseRef.current = { id: makeId('e'), type: 'erase', radius: eraserRadius() };
      setErasePreview(null);
      setDrawing(true);
      eraseAt(pos);
      scheduleRender();
      return;
    }

    // Posé sur une forme, ce n'est peut-être qu'un appui : l'annulation attend de le savoir.
    pendingUndoRef.current = null;
    if (!instrumentStartRef.current) {
      if (shapeTapRef.current?.id === e.pointerId) pendingUndoRef.current = cloneUndoSnapshot();
      else pushUndo(cloneUndoSnapshot());
    }
    const stroke = {
      id: makeId('s'),
      type: tool,
      color,
      thickness: pressureWidth(thickness, pos.pressure, tool),
      points: [{ x: pos.x, y: pos.y }],
    };
    if (tool === 'pen') Object.assign(stroke, penDash);
    const pen = tool === 'pen' && !penDash ? strokePenFor(penStyle) : null;
    if (pen) {
      // Épaisseur de base, puis un signal par point.
      inkSignalRef.current = createInkSignal();
      const { p } = inkSignalRef.current.next({
        x: pos.x,
        y: pos.y,
        pressure: e.pressure,
        pointerType: e.pointerType,
        time: e.timeStamp,
      });
      stroke.pen = pen;
      stroke.thickness = thickness;
      stroke.points = [roundPoint({ x: pos.x, y: pos.y, p })];
    }

    if (pos.onRuler) {
      instrumentStartRef.current = { x: pos.x, y: pos.y };
      instrumentEdgeRef.current = instrumentEdgeKey(pos);
      instrumentCornersRef.current = [];
    curveStartRef.current = null;
      curveStartRef.current = instrumentEdgeRef.current === PROTRACTOR_CURVE_KEY ? pos.deg : null;
    }

    currentStrokeRef.current = stroke;
    snappedRef.current = false;
    holdAnchorRef.current = { x: pos.x, y: pos.y };
    if (shapeSnapOn && tool === 'pen' && !instrumentStartRef.current) armHold();
    if (curveStartRef.current != null) followProtractorCurve(pos);
    setDrawing(true);
    scheduleRender();
  };

  const moveDraw = (e) => {
    const mine = isDrawingRef.current && e.pointerId === drawPointerRef.current?.id;
    if (mine && isGestureBlockingDraw(e)) {
      cancelActiveDraw(e);
      return;
    }
    if (isPanning && onWritePanChange) {
      e.preventDefault();
      onWritePanChange(
        clampedPan({
          x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
          y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
        })
      );
      return;
    }
    if (!mine) return;
    e.preventDefault();
    writtenAtRef.current = writtenAtRef.current ?? eventTime(e);
    const pos = getPos(e);

    if (tool === 'lasso') {
      const pts = lassoRef.current;
      if (!pts) return;
      pts.push({ x: pos.x, y: pos.y });
      lassoPathRef.current?.setAttribute('d', `M${pts.map((p) => `${p.x} ${p.y}`).join('L')}`);
      return;
    }

    if (tool === 'eraser') {
      eraserPathRef.current.push(pos);
      eraseAt(pos);
      scheduleRender();
      return;
    }

    if (instrumentStartRef.current && instrumentEdgeRef.current === PROTRACTOR_CURVE_KEY) {
      // Accroché au bord courbe : le trait suit l'arc, même si le stylet dévie.
      followProtractorCurve(pos);
      scheduleRender();
      return;
    }

    if (instrumentStartRef.current) {
      const hit = snapToInstruments(pos, instruments, 36);
      // Le bord courbe du rapporteur ne s'accroche qu'au début du trait (sinon un trait
      // le long de l'aiguille basculerait sur l'arc en le croisant).
      if (hit?.onRuler && instrumentEdgeKey(hit) !== PROTRACTOR_CURVE_KEY) {
        const key = instrumentEdgeKey(hit);
        const corner =
          key === instrumentEdgeRef.current
            ? null
            : setSquareCorner(instrumentEdgeRef.current, key, instruments);
        if (corner) {
          // Côté voisin de l'équerre : on tourne au sommet, coin net, sans lever le stylet.
          instrumentCornersRef.current = [...instrumentCornersRef.current, instrumentStartRef.current];
          instrumentStartRef.current = { x: corner.x, y: corner.y };
          instrumentEdgeRef.current = key;
          const s = currentStrokeRef.current;
          if (s.pen) {
            // Épaisseur régulière, comme les arcs du compas : le lissage du stylo arrondirait le coin.
            delete s.pen;
            s.thickness = pressureWidth(thickness, 0.5, 'pen');
          }
        }
        if (key === instrumentEdgeRef.current) {
          currentStrokeRef.current.points = guidedPolyline([
            ...instrumentCornersRef.current,
            instrumentStartRef.current,
            { x: hit.x, y: hit.y },
          ]);
        } else {
          instrumentCornersRef.current = [];
    curveStartRef.current = null;
          instrumentStartRef.current = { x: hit.x, y: hit.y };
          instrumentEdgeRef.current = key;

          currentStrokeRef.current.points = [
            instrumentStartRef.current,
            { x: hit.x, y: hit.y },
          ];
        }
      }
      scheduleRender();
      return;
    }

    if (currentStrokeRef.current?.points && !snappedRef.current) {
      const pts = currentStrokeRef.current.points;
      const events = getCoalescedPointerEvents(e);
      let changed = false;
      events.forEach((ev) => {
        const p = getPosFromClient(
          ev.clientX,
          ev.clientY,
          ev.pressure > 0 ? ev.pressure : 0.5
        );
        const last = pts[pts.length - 1];
        if (shouldAddPoint(last, p)) {
          if (currentStrokeRef.current.pen && inkSignalRef.current) {
            const sig = inkSignalRef.current.next({
              x: p.x,
              y: p.y,
              pressure: ev.pressure,
              pointerType: ev.pointerType || e.pointerType,
              time: ev.timeStamp,
            });
            if (sig.realPressure) markPressureSeen();
            pts.push(roundPoint({ x: p.x, y: p.y, p: sig.p }));
          } else {
            pts.push({ x: p.x, y: p.y });
          }
          changed = true;
        }
      });
      if (changed) scheduleRender();
      const anchor = holdAnchorRef.current;
      const last = pts[pts.length - 1];
      if (anchor && last && Math.hypot(last.x - anchor.x, last.y - anchor.y) > 7) {
        holdAnchorRef.current = { x: last.x, y: last.y };
        if (holdTimerRef.current) armHold(); // le stylet bouge : le délai repart
      }
    }
  };

  /** Stylet immobile en fin de tracé : le trait devient une forme nette, comme dans Notes. */
  function armHold() {
    clearHold();
    holdTimerRef.current = setTimeout(() => {
      const s = currentStrokeRef.current;
      if (!s || snappedRef.current || !s.points || !shapeSnapOn) return;
      const found = recognizeShape(s.points);
      if (!found) return;
      snappedRef.current = true;
      delete s.pen;
      s.thickness = pressureWidth(thickness, 0.5, 'pen');
      s.shape = found.shape;
      s.points = found.points;
      try {
        navigator.vibrate?.(8);
      } catch {
        /* sans vibration */
      }
      scheduleRender();
    }, 550);
  }

  const endDraw = (e) => {
    clearHold();
    const tap = outsideTapRef.current;
    if (tap && e?.pointerId === tap.id) {
      outsideTapRef.current = null;
      if (e.type !== 'pointercancel' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 6) setSelection(null);
    }
    if (tool === 'text' && textTapRef.current) {
      const tap = textTapRef.current;
      textTapRef.current = null;
      const moved =
        e && Math.hypot((e.clientX || tap.x) - tap.x, (e.clientY || tap.y) - tap.y) > 6;
      if (!moved && !hitTestTextAt(tap.pos)) createTextAt(tap.pos);
      return;
    }

    if (isPanning) {
      setIsPanning(false);
      release(e?.currentTarget, e.pointerId);
      setPenActive(false, e?.pointerType);
      return;
    }
    // La levée d'un autre contact (paume, doigt) ne termine pas le trait.
    if (!isDrawingRef.current || e?.pointerId !== drawPointerRef.current?.id) return;
    const type = drawPointerRef.current?.type;
    releaseDrawPointer();
    setDrawing(false);
    setPenActive(false, type);
    const base = page.strokes !== startPropRef.current ? page.strokes || [] : strokesRef.current;

    if (tool === 'lasso') {
      const pts = lassoRef.current || [];
      lassoRef.current = null;
      lassoPathRef.current?.setAttribute('d', '');
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      // Un simple appui ne sélectionne rien : il a déjà désélectionné.
      if (e?.type === 'pointercancel' || pts.length < 3 || Math.max(...xs) - Math.min(...xs) + (Math.max(...ys) - Math.min(...ys)) < 24) return;
      const found = lassoSelect({ ...page, strokes: base }, pts);
      if (selectionCount(found)) {
        setSelection(found);
        setShapeId(null);
      }
      else toast('Rien dans le lasso', { description: 'Entoure des traits, du texte ou une image.', id: 'lasso-none' });
      return;
    }

    if (tool === 'eraser') {
      const radius = eraserRadius();
      const path = eraserPathRef.current;
      const erasedStrokes = eraseStrokes(liveStrokesRef.current || strokesRef.current || [], path, radius);
      strokesRef.current = erasedStrokes;
      if (liveEraseRef.current) liveStrokeEnd({ ...liveEraseRef.current, points: path });
      liveEraseRef.current = null;
      onChange({
        strokes: erasedStrokes,
        textBoxes: eraseTextBoxes(liveTextBoxesRef.current || page.textBoxes || [], path, radius),
        instruments: eraseInstruments(
          liveInstrumentsRef.current || page.instruments || [],
          path,
          radius
        ),
      });
      liveStrokesRef.current = null;
      liveTextBoxesRef.current = null;
      liveInstrumentsRef.current = null;
      eraserPathRef.current = [];
      setErasePreview(null);
      setEraserRing(null);
      bumpInk();
      return;
    }

    const stroke = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (livePathRef.current) livePathRef.current.setAttribute('d', '');
    instrumentStartRef.current = null;
    instrumentEdgeRef.current = null;
    instrumentCornersRef.current = [];
    curveStartRef.current = null;

    if (!stroke) return;

    const shapeTap = shapeTapRef.current;
    const pending = pendingUndoRef.current;
    pendingUndoRef.current = null;
    // Appui sur une forme : ses points s'affichent, aucun point d'encre n'est posé.
    if (shapeTap && shapeTap.id === e?.pointerId && e.type !== 'pointercancel' && !snappedRef.current && isShapeTap(shapeTap)) {
      liveStrokeEnd(null);
      return;
    }
    if (pending) pushUndo(pending);

    if (stroke.points?.length >= 1) {
      // Gribouiller sur des traits ou du texte : ils disparaissent, le gribouillis aussi (« Annuler » les rend).
      if (scribbleOn && tool === 'pen' && !snappedRef.current && (isScribbleGesture(stroke.points) || isCrossOut(stroke.points, base))) {
        const left = scratchOut(base, page.textBoxes || [], stroke.points);
        if (left.changed) {
          liveStrokeEnd(null);
          strokesRef.current = left.strokes;
          onChange({ strokes: left.strokes, textBoxes: left.textBoxes });
          bumpInk();
          return;
        }
      }
      let saved = stroke;
      if (saved.points.length === 1) {
        const p = saved.points[0];
        saved = { ...saved, points: [p, { ...p, x: p.x + 0.5, y: p.y + 0.5 }] };
      }

      liveStrokeEnd(saved);
      const nextStrokes = [...base, saved];
      strokesRef.current = nextStrokes;
      onChange({ strokes: nextStrokes });
      bumpInk();
    }
  };

  /** Trait fait avec un instrument (arc du compas) : une forme parfaite, annulable. */
  const commitInstrumentStroke = (shape, points) => {
    pushUndo(cloneUndoSnapshot());
    const stroke = {
      id: makeId('s'),
      type: 'pen',
      color,
      thickness: pressureWidth(thickness, 0.5, 'pen'),
      shape,
      points,
      ...penDash,
    };
    const nextStrokes = [...(strokesRef.current || []), stroke];
    strokesRef.current = nextStrokes;
    onChange({ strokes: nextStrokes });
    bumpInk();
  };

  /** Compas verrouillé terminé, cercle couvert : ses arcs deviennent un seul cercle parfait. */
  const mergeLockedArcs = (lockId, shape) => {
    const cur = strokesRef.current || [];
    const parts = cur.filter((st) => st.shape?.lockId === lockId);
    if (!parts.length) return;
    // Arcs de couleurs ou d'épaisseurs différentes : on les laisse tels quels.
    if (parts.some((st) => st.color !== parts[0].color || st.thickness !== parts[0].thickness || st.dash !== parts[0].dash)) return;
    pushUndo(cloneUndoSnapshot());
    const circle = {
      id: makeId('s'),
      type: 'pen',
      color: parts[0].color,
      thickness: parts[0].thickness,
      ...(parts[0].dash ? { dash: parts[0].dash } : null),
      shape,
      points: arcPoints(shape),
    };
    const nextStrokes = [...cur.filter((st) => st.shape?.lockId !== lockId), circle];
    strokesRef.current = nextStrokes;
    onChange({ strokes: nextStrokes });
    bumpInk();
  };

  const eraseAt = (pos) => {
    const radius = eraserRadius();
    const path = eraserPathRef.current.length ? eraserPathRef.current : [pos];
    const erased = eraseStrokes(liveStrokesRef.current ?? strokesRef.current ?? [], path, radius);
    liveStrokesRef.current = erased;
    strokesRef.current = erased;
    liveTextBoxesRef.current = eraseTextBoxes(
      liveTextBoxesRef.current ?? page.textBoxes ?? [],
      path,
      radius
    );
    liveInstrumentsRef.current = eraseInstruments(
      liveInstrumentsRef.current ?? page.instruments ?? [],
      path,
      radius
    );
    setErasePreview({
      strokes: liveStrokesRef.current,
      textBoxes: liveTextBoxesRef.current,
      instruments: liveInstrumentsRef.current,
    });
    setEraserRing({ x: pos.x, y: pos.y, r: radius });
  };

  /* ── Sélection au lasso ── */
  const selectionPage = { strokes: strokesRef.current || [], textBoxes: page.textBoxes || [], images: page.images || [] };
  const bounds = tool === 'lasso' ? selectionBounds(selectionPage, selection) : null;
  const move = bounds && dragBy ? clampMove(bounds, dragBy.dx, dragBy.dy) : null;
  const moved = move ? moveSelection(selectionPage, selection, move.dx, move.dy) : null;

  const applyPatch = (patch) => {
    if (!Object.keys(patch).length) return;
    pushUndo(cloneUndoSnapshot());
    if (patch.strokes) strokesRef.current = patch.strokes;
    onChange(patch);
    bumpInk();
  };

  const bg = getPageBackground(page);
  const bgSrc = usePageImageSrc(bg.type === 'image' ? bg.src : null);
  const cursorClass =
    tool === 'eraser'
      ? 'canvas-eraser'
      : tool === 'text'
        ? 'canvas-text'
        : tool === 'view' || tool === 'select'
          ? ''
          : tool === 'lasso'
            ? 'cursor-crosshair'
            : 'canvas-pen';

  // Sous 100 %, c'est la vue parente qui rapetisse la page : ici, la page la remplit.
  const effectiveZoom = isActive ? Math.max(1, writeZoom) : 1;
  const paperZoomStyle =
    bg.type === 'css' && !page?.pdfBackground
      ? getPaperZoomStyle(page?.template, paperZoom ?? effectiveZoom)
      : undefined;
  const baseH = displayHeight;
  const contentW = sheetWidth * effectiveZoom;
  const contentH = displayHeight * effectiveZoom;
  const visualScale = scale * effectiveZoom;
  const panX = isActive && effectiveZoom > 1 ? writePan.x : 0;
  const panY = isActive && effectiveZoom > 1 ? writePan.y : 0;
  void inkVersion;
  const editedShape = shapeId ? (strokesRef.current || []).find((s) => s.id === shapeId && s.shape) : null;
  const reshaped = (shape) =>
    (strokesRef.current || []).map((s) => (s.id === shapeId ? { ...s, shape, points: shapeToPoints(shape) } : s));
  const inkStrokes =
    (editedShape && shapeDrag ? reshaped(shapeDrag) : null) ?? moved?.strokes ?? erasePreview?.strokes ?? strokesRef.current ?? [];
  const isZoomedForPan = isActive && writeZoom > 1.01;
  // Zoomé : pan au doigt en JS + passage auto à la page suivante au bord
  const pageTouchAction =
    penLock || isPenSessionActive() || isZoomedForPan
      ? 'none'
      : panBothAxes
        ? 'pan-x pan-y'
        : scrollDirection === 'horizontal'
          ? 'pan-x'
          : 'pan-y';
  const pageContent = (
    <>
      {bg.type === 'image' ? (
        <img
          src={bgSrc || undefined}
          alt=""
          className="absolute inset-0 w-full h-full pointer-events-none select-none"
          style={{ objectFit: bg.fit || 'fill' }}
          draggable={false}
        />
      ) : (
        <div
          className={`absolute inset-0 ${bg.className || 'bg-white'}`}
          style={paperZoomStyle}
        />
      )}
      <PageUnderlay page={moved?.images ? { ...page, images: moved.images } : page} scale={visualScale} />
      <InkSvgLayer
        strokes={inkStrokes}
        pageId={page.id}
          livePathRef={livePathRef}
        eraserPreview={eraserRing}
        dark={dark}
      />
      <div
        ref={pointerLayerRef}
        data-pointer-layer
        onPointerDown={startDraw}
        onPointerMove={moveDraw}
        onPointerUp={endDraw}
        onPointerCancel={endDraw}
        className={`absolute inset-0 ${cursorClass}`}
        style={{
          touchAction: pageTouchAction,
          zIndex: 10,
          pointerEvents: 'auto',
        }}
      />
      <GeometryInstruments
        instruments={instruments}
        scale={visualScale}
        tool={tool}
        onChange={(next) => onChange({ instruments: next })}
        onDrawPointerDown={startDraw}
        strokes={inkStrokes}
        penColor={color}
        penThickness={pressureWidth(thickness, 0.5, 'pen')}
        onCommitStroke={commitInstrumentStroke}
        onMergeLockedArcs={mergeLockedArcs}
      />
      <PageMarks pageId={page.id} strokes={inkStrokes} />
      {tool === 'lasso' ? (
        <svg
          viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
          className="pointer-events-none absolute inset-0 h-full w-full text-brand-600"
          style={{ zIndex: 30 }}
          aria-hidden="true"
        >
          <path ref={lassoPathRef} fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="2" strokeDasharray="7 6" strokeLinejoin="round" />
        </svg>
      ) : null}
      {bounds ? (
        <LassoSelection
          bounds={move ? { ...bounds, x: bounds.x + move.dx, y: bounds.y + move.dy } : bounds}
          scale={visualScale}
          colorable={selection.strokes.length + selection.texts.length > 0}
          cancelRef={cancelDragRef}
          onDragStart={(pointerType) => {
            onRequestActivate?.();
            setPenActive(true, pointerType);
          }}
          onDrag={setDragBy}
          onDrop={(by, pointerType) => {
            setDragBy(null);
            setPenActive(false, pointerType);
            if (!by) return;
            const d = clampMove(bounds, by.dx, by.dy);
            if (d.dx || d.dy) applyPatch(moveSelection(selectionPage, selection, d.dx, d.dy));
          }}
          onCopy={() => {
            const copy = copySelection(selectionPage, selection);
            applyPatch(copy.patch);
            setSelection(copy.selection);
          }}
          onDelete={() => {
            applyPatch(deleteSelection(selectionPage, selection));
            setSelection(null);
          }}
          onColor={(c) => applyPatch(recolorSelection(selectionPage, selection, c))}
          onTranscribe={
            onTranscribe && writingStrokes(selectionPage, selection).length
              ? () => onTranscribe(page.id, writingStrokes(selectionPage, selection))
              : undefined
          }
        />
      ) : null}
      {editedShape ? (
        <ShapeEditor
          shape={shapeDrag || editedShape.shape}
          scale={visualScale}
          toPage={getPosFromClient}
          cancelRef={cancelDragRef}
          onDragStart={(pointerType) => {
            onRequestActivate?.();
            setPenActive(true, pointerType);
          }}
          onDrag={setShapeDrag}
          onDrop={(shape, pointerType) => {
            setShapeDrag(null);
            setPenActive(false, pointerType);
            if (shape) applyPatch({ strokes: reshaped(shape) });
          }}
        />
      ) : null}
      <PageObjectsOverlay
        page={page}
        scale={visualScale}
        tool={tool}
        selectedId={selectedObjectId}
        onSelect={setSelectedObjectId}
        onChange={onChange}
        onBegin={() => pushUndo(cloneUndoSnapshot())}
      />
      <div
        className="absolute inset-0"
        style={{
          width: PAGE_W,
          height: PAGE_H,
          transform: `scale(${visualScale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
          zIndex: 20,
        }}
      >
        {(moved?.textBoxes ?? displayTextBoxes ?? []).map((t) => (
          <TextBox
            key={t.id}
            box={{ ...t, scale: visualScale, zoom: 1 }}
            dark={dark}
            tool={tool}
            editing={editingTextId === t.id}
            selected={selectedTextId === t.id}
            onSelect={() => {
              if (selectedTextId === t.id) {
                setEditingTextId(t.id);
              } else {
                setSelectedTextId(t.id);
                setEditingTextId(null);
              }
            }}
            onDragStart={() => pushUndo(cloneUndoSnapshot())}
            onPointerActive={(on, pointerType) => {
              if (on) onRequestActivate?.();
              setPenActive(on, pointerType);
            }}
            onEdit={() => {
              setEditingTextId(t.id);
              setSelectedTextId(t.id);
            }}
            onBlur={() => setEditingTextId(null)}
            onChange={(patch) => {
              liveText(page.id, { ...(page.textBoxes || []).find((b) => b.id === t.id), ...patch });
              onChange({
                textBoxes: (page.textBoxes || []).map((b) =>
                  b.id === t.id ? { ...b, ...patch } : b
                ),
              });
            }}
          />
        ))}
        {tool === 'text' && selectedTextBox && !editingTextId && (
          <TextBoxToolbar
            box={selectedTextBox}
            scale={visualScale}
            onChange={(patch) =>
              onChange({
                textBoxes: (page.textBoxes || []).map((b) =>
                  b.id === selectedTextId ? { ...b, ...patch } : b
                ),
              })
            }
          />
        )}
      </div>
    </>
  );

  return (
    <div
      ref={viewportRef}
      data-page-viewport
      className={`relative bg-white overflow-hidden shadow-lg ${isActive ? 'ring-2 ring-brand-500/40' : ''}`}
      style={{ width: '100%', height: baseH, touchAction: pageTouchAction, backgroundColor: paperColor(page) }}
      onPointerMove={isPanning ? moveDraw : undefined}
      onPointerUp={isPanning ? endDraw : undefined}
      onPointerCancel={isPanning ? endDraw : undefined}
    >
      <div
        className="absolute top-0 left-0"
        style={{
          width: contentW,
          height: contentH,
          transform: panX || panY ? `translate(${panX}px, ${panY}px)` : undefined,
          willChange: effectiveZoom > 1 ? 'transform' : undefined,
        }}
      >
        <div className="relative" style={{ width: contentW, height: contentH }}>
          {pageContent}
        </div>
      </div>
      {isActive && instruments.length ? (
        <InstrumentReach
          viewportRef={viewportRef}
          layerRef={pointerLayerRef}
          instruments={instruments}
          scale={visualScale}
          onChange={(next) => onChange({ instruments: next })}
        />
      ) : null}
    </div>
  );
};

export default PageSheet;
