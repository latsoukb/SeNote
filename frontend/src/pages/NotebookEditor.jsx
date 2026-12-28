import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useParams, useLocation, Link, Navigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { useNotes } from '../context/NotesContext';
import { useSettings } from '../context/SettingsContext';
import { paperName } from '../lib/paper';
import { clearablePart, withPart, withoutPart } from '../lib/clearPage';
import ConfirmDialog from '../components/ui/confirm-dialog';
import { isPdfPage } from '../lib/pageTemplates';
import Toolbar from '../components/Toolbar';
import PdfDocumentView from '../components/PdfDocumentView';
import NativeSinglePageView from '../components/NativeSinglePageView';
import { isKioskApp, isTabletView } from '../lib/platform';
import { useSettingsLauncher } from '../components/TabletShell';
import EditorBars from '../components/editor/EditorBars';
import { useFriends } from '../context/FriendsContext';
import { useCollab } from '../context/CollabContext';
import { useAuth } from '../context/AuthContext';
import PresenceFaces, { usePeopleHere } from '../components/collab/PresenceFaces';
import { isMineElement, ownSnapshotPatch } from '../lib/collab/model';
import InsertSheet from '../components/editor/InsertSheet';
import { createImageObject, createMask, setAllMasks } from '../lib/pageObjects';
import { prepareImageFile, ImageFileError } from '../lib/imageFile';
import { stickerToPngDataUrl } from '../lib/stickers';
import { hasRoomForPageImages, storePageImages } from '../lib/pageImages';
import NotebookSearchSheet from '../components/editor/NotebookSearchSheet';
import VersionsSheet from '../components/editor/VersionsSheet';
import RevisionSheet from '../components/senia/RevisionSheet';
import AudioBar from '../components/audio/AudioBar';
import { setPageMarks } from '../lib/pageMarks';
import { VERSION_EVERY_MS, keepVersion } from '../lib/versions';
import { isPenSessionActive } from '../lib/pointerInput';
import HandwritingSheet from '../components/editor/HandwritingSheet';
import { LassoContext } from '../components/LassoSelection';
import { isSeniaLive } from '../lib/senia';
import { HandwritingError, countLines, renderStrokesImage, textBoxForTranscription, transcribeHandwriting } from '../lib/handwriting';
import FloatingPills from '../components/editor/FloatingPills';
import PomodoroPill from '../components/pomodoro/PomodoroPill';
import { CalculatorLauncher } from '../components/calc/Calculator';
import DevoirBar from '../components/devoirs/DevoirBar';
import { listDevoirs } from '../lib/devoirs/api';
import { onlineSujet } from '../lib/devoirs/files';
import { pathNames } from '../lib/folderTree';
import PageTemplateSheet from '../components/editor/PageTemplateSheet';
import PagesPanel from '../components/editor/PagesPanel';
import SplitLayout from '../components/split/SplitLayout';
import SplitPicker from '../components/split/SplitPicker';
import { useSplit } from '../context/SplitContext';
import SeniaPanel from '../components/senia/SeniaPanel';
import { snapshotPage } from '../lib/senia/pageSnapshot';
import { useSeniaEnabled } from '../lib/senia/access';
import { useEntitlement } from '../context/EntitlementContext';
import LockedNotice from '../components/editor/LockedNotice';
import { useMediaQuery, WIDE_LAYOUT_QUERY } from '../hooks/useMediaQuery';
import { notifyUndo } from '../lib/notify';
import TextPromptDialog from '../components/ui/text-prompt-dialog';
import OpenNotebookTabBar from '../components/OpenNotebookTabBar';
import ExamBar from '../components/exam/ExamBar';
import { useExamMode } from '../components/exam/useExamMode';
import { clearSession } from '../lib/exam/store';
import { insertsIntoSubject, isSubjectPage, safeAddMode, subjectPageCount } from '../lib/exam/subjectGuard';
import { useOpenNotebooks } from '../context/OpenNotebooksContext';
import { flattenPages, getNotebookSections, locatePage } from '../lib/notebookSections';
import { clampPageIdx } from '../lib/notebookSession';
import { createCompass, createProtractor, createRuler, createSetSquare } from '../lib/instrumentSnap';
import { visibleRectOf } from '../components/InstrumentReach';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import {
  colorForTool,
  loadColorFavorites,
  loadThicknessFavorites,
  saveColorFavorites,
  saveThicknessFavorites,
  thicknessForTool,
  withFavoriteValue,
  withSelected,
} from '../lib/toolFavorites';
import { MIN_ZOOM, MAX_ZOOM, DEFAULT_WRITE_ZOOM } from '../components/NoteCanvas';
import { doubleTapTarget, minZoomFor } from '../lib/zoomRange';
import { useDoubleTap } from '../lib/useMarginZoom';
import { toast } from 'sonner';


const CORRECTION_RED = '#DC2626';

const NotebookEditor = () => {
  const { id } = useParams();
  const { settings } = useSettings();
  const {
    folders,
    movedIds,
    getNotebook,
    updateNotebook,
    addPage,
    insertPageAt,
    deletePage,
    updatePage,
    setPageTemplate,
    setNotebookTemplate,
    restorePageFromTrash,
    restoreVersion,
  } = useNotes();

  const {
    openNotebook,
    getNotebookSession,
    updateNotebookSession,
    getUndoStacks,
  } = useOpenNotebooks();
  const notebook = getNotebook(id);
  // Cahier verrouillé (gratuit, au-delà de 3) : lecture seule. L'export PDF reste possible.
  const { isNotebookLocked } = useNotes();
  const { enabled: friendsEnabled, openShare } = useFriends();
  const { openPremium } = useEntitlement();
  const { enabled: collabEnabled, openInvite, setOpenPage } = useCollab();
  const [insertOpen, setInsertOpen] = useState(false);
  const [hw, setHw] = useState(null); // écriture → texte : { status, preview, text, message, pageId, ids, bounds, retry }
  // Zone tout juste transcrite : sélectionnée d'office, on la déplace sans changer d'outil.
  const [focusText, setFocusText] = useState(null);
  const hwAbort = useRef(null);
  const foundTimer = useRef(null);
  useEffect(() => () => {
    clearTimeout(foundTimer.current);
    setPageMarks({ found: null });
  }, []);
  useEffect(() => () => hwAbort.current?.abort(), []);
  const { user: authUser } = useAuth();
  const locked = Boolean(notebook && isNotebookLocked(notebook.id));
  // Épreuve : ni SeNia, ni document à côté, ni insertion, ni partage.
  const { exam, finishing, finish: finishExam, abandon: abandonExam } = useExamMode(notebook);
  // Cahier partagé en lecture seule : même verrou, mais sans proposer Premium.
  const viewerOnly = Boolean(notebook?.collab?.role === 'viewer');
  const peopleHere = usePeopleHere(notebook?.collab ? notebook.id : null, authUser?.id);
  /** Vrai (et ouvre l'écran Premium) si l'action est refusée parce que le cahier est verrouillé. */
  const deny = () => {
    if (!locked) return false;
    if (viewerOnly) toast('Lecture seule', { description: 'Le propriétaire t’a invité à lire ce cahier.', id: 'collab-viewer' });
    else openPremium('locked');
    return true;
  };
  const sections = notebook ? getNotebookSections(notebook) : [];
  const initialSession = id ? getNotebookSession(id) : null;

  useEffect(() => {
    if (id) openNotebook(id);
  }, [id, openNotebook]);

  const [currentPageIdx, setCurrentPageIdx] = useState(
    () => initialSession?.currentPageIdx ?? 0
  );
  const [sidebarOpen, setSidebarOpen] = useState(
    () => initialSession?.sidebarOpen ?? false
  );
  const [addPageOpen, setAddPageOpen] = useState(false);
  const [addPageMode, setAddPageMode] = useState('after'); // end | before | after
  const [notebookTemplateOpen, setNotebookTemplateOpen] = useState(false);
  const [goToPageOpen, setGoToPageOpen] = useState(false);
  const [pageStyleTarget, setPageStyleTarget] = useState(null);
  const [clearTarget, setClearTarget] = useState(null); // page à effacer, en attente de confirmation
  const [seniaOpen, setSeniaOpen] = useState(false);
  const [sheet, setSheet] = useState(null); // 'search' | 'revision' | 'audio' | 'versions'
  const askedQuery = useLocation().state?.search || '';
  useEffect(() => {
    if (askedQuery) setSheet('search'); // ouvert depuis la recherche de « Mes cahiers »
  }, [id, askedQuery]);
  const sheetProps = (name) => ({ open: sheet === name, onOpenChange: (open) => setSheet((s) => (open ? name : s === name ? null : s)) });
  const [splitPickerOpen, setSplitPickerOpen] = useState(false);
  const { reference: splitReference, openSubject, closeReference, tucked: splitTucked, setTucked: setSplitTucked } = useSplit();
  const seniaAccess = useSeniaEnabled();
  const seniaEnabled = seniaAccess && !exam;
  const wideLayout = useMediaQuery(WIDE_LAYOUT_QUERY);
  const [barsHeight, setBarsHeight] = useState(0);
  const barsRef = useRef(null);
  const { openSettings, settingsDialog } = useSettingsLauncher();

  const [tool, setTool] = useState('pen');
  const [colorFavorites, setColorFavorites] = useState(loadColorFavorites);
  const [thicknessFavorites, setThicknessFavorites] = useState(loadThicknessFavorites);

  /** Met à jour les favoris de couleur et les enregistre. */
  const updateColors = useCallback((fn) => {
    setRedPen(false);
    setColorFavorites((prev) => {
      const next = fn(prev);
      saveColorFavorites(next);
      return next;
    });
  }, []);

  const updateThickness = useCallback((fn) => {
    setThicknessFavorites((prev) => {
      const next = fn(prev);
      saveThicknessFavorites(next);
      return next;
    });
  }, []);

  // Correction d'une copie : on commence au stylo rouge, jusqu'à ce qu'une autre couleur soit choisie.
  const [redPen, setRedPen] = useState(true);
  const correcting = notebook?.devoir?.kind === 'correction';
  // Le stylo rouge ne remplace aucun favori enregistré : il occupe seulement la pastille affichée.
  const shownColors = correcting && redPen
    ? withFavoriteValue(colorFavorites, 'pen', colorFavorites.pen.selected, CORRECTION_RED)
    : colorFavorites;
  const color = colorForTool(shownColors, tool);
  const thickness = thicknessForTool(thicknessFavorites, tool);
  const [writeZoom, setWriteZoom] = useState(
    () => initialSession?.writeZoom ?? DEFAULT_WRITE_ZOOM
  );
  const [writePan, setWritePan] = useState(
    () => initialSession?.writePan ?? { x: 0, y: 0 }
  );

  // Dézoom (ticket .scratch/dezoom) : zoom de la « page entière » (tablette : 100 %),
  // et minimum = la moitié.
  const [wholePageZoom, setWholePageZoom] = useState(1);
  const viewAreaRef = useRef(null);

  const undoStackRef = useRef({});
  const redoStackRef = useRef({});
  const [pageSyncRevision, setPageSyncRevision] = useState(
    () => initialSession?.pageSyncRevision ?? 0
  );

  const scrollToPageRef = useRef(null);
  const sessionLiveRef = useRef({});

  // Toutes les pages du cahier, intercalaires à la suite ; chaque page garde son intercalaire.
  const pages = flattenPages(sections);
  const lastSection = sections[sections.length - 1] || null;
  const sectionOfPage = (pageId) => locatePage(sections, pageId)?.section || null;
  const sectionStarts = {};
  if (sections.length > 1) {
    let n = 0;
    sections.forEach((s) => {
      if (s.pages.length) sectionStarts[n] = s.title;
      n += s.pages.length;
    });
  }

  sessionLiveRef.current = {
    currentPageIdx,
    writeZoom,
    writePan,
    sidebarOpen,
    pageSyncRevision,
  };

  useEffect(() => {
    if (!id) return;
    const stacks = getUndoStacks(id);
    undoStackRef.current = stacks.undo;
    redoStackRef.current = stacks.redo;

    const session = getNotebookSession(id);
    const pageIdx = clampPageIdx(session.currentPageIdx, pages.length);
    setCurrentPageIdx(pageIdx);
    setWriteZoom(session.writeZoom);
    setWritePan({ ...session.writePan });
    setSidebarOpen(isKioskApp() ? false : session.sidebarOpen);
    if (isKioskApp()) {
      updateNotebookSession(id, { sidebarOpen: false });
    }
    setPageSyncRevision(session.pageSyncRevision ?? 0);
    setAddPageOpen(false);
    setPageStyleTarget(null);

    const timer = setTimeout(() => {
      scrollToPageRef.current?.(pageIdx, false);
    }, 0);

    return () => {
      clearTimeout(timer);
      updateNotebookSession(id, sessionLiveRef.current);
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!id) return;
    updateNotebookSession(id, sessionLiveRef.current);
  }, [id, currentPageIdx, writeZoom, writePan, sidebarOpen, pageSyncRevision, updateNotebookSession]);

  useEffect(() => {
    if (!id || pages.length === 0) return;
    setCurrentPageIdx((idx) => {
      const clamped = clampPageIdx(idx, pages.length);
      return clamped === idx ? idx : clamped;
    });
  }, [id, pages.length]);

  /** Changement auto (scroll, stylet, ou passage au bord en zoom) */
  const handlePageChange = useCallback((idx, options = {}) => {
    setCurrentPageIdx(idx);
    setWritePan({ x: 0, y: 0 });
    if (options.resetZoom) {
      setWriteZoom(MIN_ZOOM);
    }
  }, []);

  const handleSidebarPage = useCallback((idx) => {
    setCurrentPageIdx(idx);
    setWritePan({ x: 0, y: 0 });
    setWriteZoom(DEFAULT_WRITE_ZOOM);
    scrollToPageRef.current?.(idx);
  }, []);

  const handleAutoAddPage = useCallback(
    (template) => {
      if (!notebook || !lastSection || locked) return;
      const newIdx = pages.length;
      addPage(notebook.id, lastSection.id, template);
      setCurrentPageIdx(newIdx);
    },
    [addPage, notebook, lastSection, pages.length, locked]
  );

  // Versions : à l'ouverture, toutes les dix minutes, et en quittant le cahier. Pas pour un cahier partagé.
  const versionedRef = useRef(null);
  versionedRef.current = notebook && !notebook.collab && !locked && !exam ? notebook : null;
  useEffect(() => {
    const keep = () => versionedRef.current?.id === id && keepVersion(versionedRef.current).catch(() => {});
    const opened = setTimeout(keep, 1500);
    let retry;
    const timer = setInterval(() => {
      const whenIdle = () => (isPenSessionActive() ? (retry = setTimeout(whenIdle, 2000)) : keep());
      whenIdle();
    }, VERSION_EVERY_MS);
    return () => {
      clearTimeout(opened);
      clearTimeout(retry);
      clearInterval(timer);
      keep();
    };
  }, [id]);

  const currentPage = pages[currentPageIdx] || pages[0];
  // Cahier partagé : dire aux autres sur quelle page je suis, et partir proprement.
  const collabId = notebook?.collab ? notebook.id : null;
  const presencePageId = currentPage?.id || 'cover';
  useEffect(() => {
    if (collabId) setOpenPage(collabId, presencePageId);
  }, [collabId, presencePageId, setOpenPage]);
  useEffect(
    () => () => {
      if (collabId) setOpenPage(collabId, null);
    },
    [collabId, setOpenPage]
  );

  useEffect(() => {
    const blockSafariZoom = (e) => e.preventDefault();
    const blockTrackpadZoom = (e) => {
      if (e.defaultPrevented) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.target?.closest?.('[data-page-viewport]')) return;
      e.preventDefault();
    };
    document.addEventListener('gesturestart', blockSafariZoom, { passive: false });
    document.addEventListener('gesturechange', blockSafariZoom, { passive: false });
    document.addEventListener('gestureend', blockSafariZoom, { passive: false });
    document.addEventListener('wheel', blockTrackpadZoom, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', blockSafariZoom);
      document.removeEventListener('gesturechange', blockSafariZoom);
      document.removeEventListener('gestureend', blockSafariZoom);
      document.removeEventListener('wheel', blockTrackpadZoom);
    };
  }, []);

  // Hauteur des barres posées par-dessus la page : la page commence dessous.
  useEffect(() => {
    const el = barsRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBarsHeight(el.offsetHeight));
    ro.observe(el);
    setBarsHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, [notebook?.id]);

  // Raccourcis clavier du zoom sur ordinateur : Ctrl + / Ctrl − / Ctrl 0.
  const zoomKeysRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => zoomKeysRef.current?.(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tabletView = isTabletView();
  const effectiveWholePage = tabletView ? 1 : wholePageZoom;
  const minZoom = minZoomFor(effectiveWholePage);

  // Double tap du doigt : page entière ↔ 100 %.
  useDoubleTap(viewAreaRef, {
    fingerOnPage: settings.stylusOnly !== false,
    onDoubleTap: () => {
      setWriteZoom((z) => doubleTapTarget(z, effectiveWholePage));
      setWritePan({ x: 0, y: 0 });
    },
  });

  // Pendant l'épreuve aussi : le sujet peut s'ouvrir à côté de la copie (bouton « Sujet à côté »).
  const Workspace = SplitLayout;
  // Pages du sujet en tête du cahier : seulement pour une épreuve commencée avant que le sujet flotte à côté.
  const subjectPages = notebook?.sujet ? 0 : subjectPageCount(exam);
  const sujetId = notebook?.sujet ? notebook.id : null;
  const subjectOpen = splitReference?.doc.kind === 'subject';
  // Le sujet n'accompagne que son cahier ; pendant l'épreuve, seul le sujet peut être à côté.
  useEffect(() => {
    if (!splitReference) return;
    const isSubject = splitReference.doc.kind === 'subject';
    const mine = isSubject && splitReference.doc.id === `subject:${id}` && (exam || sujetId === id);
    if (exam ? !mine : isSubject && !mine) closeReference();
  }, [exam, id, sujetId, splitReference, closeReference]);
  // Images du sujet absentes d'ici : le sujet du devoir est relu en ligne.
  const devoirId = notebook?.devoir?.id;
  const sujetFile = notebook?.sujet?.fichier;
  const showSubject = useCallback(
    (nb, count) => openSubject(nb, count, devoirId ? async (kept) => {
      const path = sujetFile || (await listDevoirs()).learning.find((d) => d.id === devoirId)?.file_path;
      return path ? onlineSujet(path, kept) : null;
    } : null),
    [openSubject, devoirId, sujetFile]
  );
  // Le cahier s'ouvre avec son sujet à côté (une fois par ouverture : on reste libre de le fermer).
  const subjectShownFor = useRef(null);
  useEffect(() => {
    const key = exam?.id || sujetId;
    if (!key || !notebook || subjectShownFor.current === key || (!notebook.sujet && !subjectPages)) return;
    subjectShownFor.current = key;
    showSubject(notebook, subjectPages);
  }, [exam, sujetId, notebook, subjectPages, showSubject]);
  const toggleSubject = () => {
    if (subjectOpen && splitTucked) setSplitTucked(false);
    else if (subjectOpen) closeReference();
    else showSubject(notebook, subjectPages);
  };

  if (!notebook && movedIds?.[id]) return <Navigate replace to={`/notebook/${movedIds[id]}`} />;

  if (!notebook) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-slate-500 mb-4">Cahier introuvable</p>
          <Button asChild>
            <Link to="/" onClick={() => clearSession()}>Retour à la bibliothèque</Link>
          </Button>
        </div>
      </div>
    );
  }

  const renameNotebook = (title) => {
    if (exam || deny()) return;
    updateNotebook(notebook.id, { title });
  };

  /** Ajoute une page ; sans `template`, reprend celui de la page courante (PDF → vierge). */
  const handleAddPage = (template, requested = addPageMode) => {
    if (deny()) {
      setAddPageOpen(false);
      return;
    }
    const tpl =
      template ||
      (isPdfPage(currentPage) ? 'blank' : currentPage?.template) ||
      notebook.pageTemplate ||
      'blank';
    // Épreuve : une page n'entre jamais au milieu du sujet (elle part à la fin de la copie).
    const mode = exam ? safeAddMode(requested, currentPageIdx, subjectPages) : requested;

    const here = currentPage ? locatePage(sections, currentPage.id) : null;
    if (!lastSection || (mode !== 'end' && !here)) return;

    let newIdx;
    if (mode === 'end') {
      addPage(notebook.id, lastSection.id, tpl);
      newIdx = pages.length;
    } else if (mode === 'before') {
      insertPageAt(notebook.id, here.section.id, here.idx, tpl);
      newIdx = currentPageIdx;
    } else {
      insertPageAt(notebook.id, here.section.id, here.idx + 1, tpl);
      newIdx = currentPageIdx + 1;
    }
    setCurrentPageIdx(newIdx);
    setWritePan({ x: 0, y: 0 });
    setAddPageOpen(false);
    // La pastille « 4 / 12 » confirme l'ajout ; on amène la nouvelle page à l'écran.
    setTimeout(() => scrollToPageRef.current?.(newIdx), 60);
  };

  /** Envoie la page à la Corbeille ; « Annuler » la remet à sa place. */
  const handleDeletePage = (page, idx) => {
    if (deny()) return;
    if (exam && isSubjectPage(idx, subjectPages)) {
      toast('Le sujet reste en place pendant l’épreuve', { id: 'exam-subject-keep' });
      return;
    }
    const section = sectionOfPage(page.id);
    if (!section || pages.length <= 1) return;
    deletePage(notebook.id, section.id, page.id);
    setCurrentPageIdx((cur) => (idx < cur || cur >= pages.length - 1 ? Math.max(0, cur - 1) : cur));
    notifyUndo(`Page ${idx + 1} déplacée vers la Corbeille`, {
      onUndo: () => restorePageFromTrash(`${notebook.id}-${page.id}`),
    });
  };

  /** « Insérer une page avant / après » depuis le menu d'une miniature. */
  const handleInsertFromPanel = (idx, position) => {
    if (deny()) return;
    if (exam && insertsIntoSubject(idx, position, subjectPages)) {
      handleAddPage(undefined, 'end');
      return;
    }
    const ref = pages[idx];
    const here = ref ? locatePage(sections, ref.id) : null;
    if (!here) return;
    const tpl = (isPdfPage(ref) ? 'blank' : ref?.template) || notebook.pageTemplate || 'blank';
    const at = position === 'before' ? idx : idx + 1;
    insertPageAt(notebook.id, here.section.id, position === 'before' ? here.idx : here.idx + 1, tpl);
    setCurrentPageIdx(at);
    setWritePan({ x: 0, y: 0 });
    setTimeout(() => scrollToPageRef.current?.(at), 60);
  };

  const handlePageUpdate = (pageId, patch) => {
    if (locked) return;
    const section = sectionOfPage(pageId);
    if (!section) return;
    updatePage(notebook.id, section.id, pageId, patch);
  };

  const pushUndo = (pageId, snapshot) => {
    const stack = undoStackRef.current[pageId] || [];
    stack.push(snapshot);
    if (stack.length > 50) stack.shift();
    undoStackRef.current[pageId] = stack;
    redoStackRef.current[pageId] = [];
  };

  const clonePageSnapshot = (page) => ({
    strokes: (page.strokes || []).map((s) => ({
      ...s,
      points: s.points ? s.points.map((p) => ({ ...p })) : s.points,
      shape: s.shape ? { ...s.shape } : s.shape,
    })),
    textBoxes: (page.textBoxes || []).map((t) => ({ ...t })),
    instruments: (page.instruments || []).map((i) => ({ ...i })),
    images: (page.images || []).map((i) => ({ ...i })),
    masks: (page.masks || []).map((m) => ({ ...m })),
  });

  // Cahier partagé : annuler / rétablir ne concerne que mes éléments, jamais ceux des autres.
  const snapshotPatch = (snap) =>
    notebook?.collab ? ownSnapshotPatch(currentPage, snap, (kind, id) => isMineElement(notebook, kind, id)) : clonePageSnapshot(snap);

  /* ── Notes+ : images, stickers, caches et marge ── */
  const insertActions = {
    addImageFile: async (file) => {
      if (deny()) return;
      try {
        const { dataUrl, w, h } = await prepareImageFile(file);
        await placeImage(dataUrl, w, h);
      } catch (err) {
        toast.error('Image non ajoutée', { description: err instanceof ImageFileError ? err.message : 'Elle n’a pas pu être ouverte.' });
      }
    },
    addSticker: async (sticker) => {
      if (deny()) return;
      try {
        await placeImage(await stickerToPngDataUrl(sticker), 1, 1, 0.2);
      } catch {
        toast.error('Sticker non ajouté');
      }
    },
    addMask: () => {
      if (deny() || !currentPage) return;
      pushUndo(currentPage.id, clonePageSnapshot(currentPage));
      handlePageUpdate(currentPage.id, { masks: [...(currentPage.masks || []), createMask((currentPage.masks || []).length)] });
      setTool('select');
    },
    setMasks: (hidden) => {
      if (deny() || !currentPage) return;
      pushUndo(currentPage.id, clonePageSnapshot(currentPage));
      handlePageUpdate(currentPage.id, { masks: setAllMasks(currentPage.masks, hidden) });
    },
    removeMasks: () => {
      if (deny() || !currentPage) return;
      pushUndo(currentPage.id, clonePageSnapshot(currentPage));
      handlePageUpdate(currentPage.id, { masks: [] });
      toast('Caches supprimés', { description: 'Annuler les ramène.' });
    },
    setMargin: (side, wholeNotebook) => {
      if (deny() || !currentPage) return;
      (wholeNotebook ? pages : [currentPage]).forEach((p) => handlePageUpdate(p.id, { margin: side || undefined }));
    },
  };
  async function placeImage(dataUrl, w, h, frac = 0.45) {
    if (!currentPage) return;
    if (!(await hasRoomForPageImages(dataUrl.length * 0.75))) {
      toast.error('Plus de place sur cet appareil', { description: 'Supprime des PDF ou des cahiers, puis réessaie.' });
      return;
    }
    const [ref] = await storePageImages([dataUrl]);
    const obj = createImageObject(ref, w, h, ((currentPage.images || []).length % 6) * 18, frac);
    pushUndo(currentPage.id, clonePageSnapshot(currentPage));
    handlePageUpdate(currentPage.id, { images: [...(currentPage.images || []), obj] });
    setTool('select');
  }

  /* ── Écriture → texte (depuis la sélection au lasso) ── */
  const transcribeSelection = (pageId, strokes) => {
    if (deny()) return;
    const img = renderStrokesImage(strokes);
    if (!img) return;
    runTranscription({ pageId, ids: strokes.map((s) => s.id), strokes, lineCount: countLines(strokes), dataUrl: img.dataUrl, preview: img.dataUrl });
  };
  // Seulement avec le vrai SeNia (l'édition école n'a qu'une démonstration), et jamais en épreuve.
  const lassoActions = { onTranscribe: isSeniaLive(authUser) && seniaEnabled ? transcribeSelection : null, focusText };
  async function runTranscription(job) {
    hwAbort.current?.abort();
    const ctl = new AbortController();
    hwAbort.current = ctl;
    setHw({ ...job, status: 'working' });
    try {
      const text = await transcribeHandwriting(job.dataUrl, ctl.signal, job.lineCount);
      if (ctl.signal.aborted) return;
      setHw({ ...job, status: 'ready', text });
    } catch (err) {
      if (err?.name === 'AbortError' || ctl.signal.aborted) return;
      setHw({ ...job, status: 'error', message: err instanceof HandwritingError ? err.message : 'La conversion n’a pas pu se faire.', retry: true });
    }
  }
  const closeHw = () => {
    hwAbort.current?.abort();
    setHw(null);
  };
  const applyHw = (replace) => {
    if (!hw || deny()) return;
    const page = pages.find((p) => p.id === hw.pageId);
    if (!page) return closeHw();
    const box = textBoxForTranscription(hw.text.trim(), hw.strokes);
    if (!box) return closeHw();
    // « Ajouter à côté » : sous l'écriture, qui reste lisible.
    if (!replace) box.y = Math.min(PAGE_H - box.height, box.y + box.height + 12);
    pushUndo(page.id, clonePageSnapshot(page));
    const gone = new Set(hw.ids);
    handlePageUpdate(page.id, {
      textBoxes: [...(page.textBoxes || []), box],
      ...(replace ? { strokes: (page.strokes || []).filter((s) => !gone.has(s.id)) } : {}),
    });
    setPageSyncRevision((r) => r + 1);
    setHw(null);
    setTool('pen');
    setFocusText({ pageId: page.id, id: box.id });
  };

  /* ── Effacer la page ── */
  // Cahier partagé : le propriétaire peut tout effacer, un invité seulement ce qui est de lui.
  const ownsPage = !notebook?.collab || notebook.collab.role === 'owner';
  const clearable = (page, idx = pages.findIndex((p) => p.id === page?.id)) => {
    if (!page || locked || finishing || (exam && isSubjectPage(idx, subjectPages))) return null;
    return clearablePart(page, ownsPage ? undefined : (kind, id) => isMineElement(notebook, kind, id));
  };
  const clearIndex = clearTarget ? pages.findIndex((p) => p.id === clearTarget) : -1;
  const clearPage = () => {
    const page = pages[clearIndex];
    if (!page || deny()) return;
    const removed = clearable(page, clearIndex);
    if (!removed) return;
    // L'état d'avant rejoint aussi « Versions précédentes ».
    if (versionedRef.current?.id === notebook.id) keepVersion(notebook).catch(() => {});
    pushUndo(page.id, { ...clonePageSnapshot(page), removed });
    handlePageUpdate(page.id, withoutPart(page, removed));
    setPageSyncRevision((r) => r + 1);
    const { id: notebookId } = notebook;
    const stacks = undoStackRef.current; // ceux de ce cahier, même si un autre est ouvert entre-temps
    const section = sectionOfPage(page.id);
    notifyUndo(`Page ${clearIndex + 1} effacée`, {
      onUndo: () => {
        // Le même « Annuler » que celui de la barre : une seule des deux annulations agit.
        const stack = stacks[page.id] || [];
        const at = stack.findIndex((s) => s.removed === removed);
        if (at < 0) return;
        stack.splice(at, 1);
        updatePage(notebookId, section.id, page.id, (live) => withPart(live, removed));
        setPageSyncRevision((r) => r + 1);
      },
    });
  };

  const handleUndo = () => {
    if (deny()) return;
    const stack = undoStackRef.current[currentPage.id] || [];
    if (stack.length === 0) return;
    const prev = stack.pop();
    const redo = redoStackRef.current[currentPage.id] || [];
    redo.push({ ...clonePageSnapshot(currentPage), removed: prev.removed });
    redoStackRef.current[currentPage.id] = redo;
    handlePageUpdate(currentPage.id, prev.removed ? withPart(currentPage, prev.removed) : snapshotPatch(prev));
    setPageSyncRevision((r) => r + 1);
  };

  const handleRedo = () => {
    if (deny()) return;
    const redo = redoStackRef.current[currentPage.id] || [];
    if (redo.length === 0) return;
    const next = redo.pop();
    const stack = undoStackRef.current[currentPage.id] || [];
    stack.push({ ...clonePageSnapshot(currentPage), removed: next.removed });
    undoStackRef.current[currentPage.id] = stack;
    handlePageUpdate(currentPage.id, next.removed ? withoutPart(currentPage, next.removed) : snapshotPatch(next));
    setPageSyncRevision((r) => r + 1);
  };

  /** Résultat de recherche : va à la page et montre la ligne quelques secondes. */
  const showFound = (hit) => {
    setSheet(null);
    if (hit.pageIndex !== currentPageIdx) handleSidebarPage(hit.pageIndex);
    if (!hit.box) return;
    setPageMarks({ found: { pageId: hit.pageId, box: hit.box } });
    clearTimeout(foundTimer.current);
    foundTimer.current = setTimeout(() => setPageMarks({ found: null }), 5000);
  };

  const handleRestoreVersion = async (saved) => {
    if (deny()) return false;
    const undo = await restoreVersion(notebook.id, saved);
    if (!undo) return false;
    // Annuler / Rétablir d'avant ne correspond plus aux pages remises.
    const reset = () => {
      Object.keys(undoStackRef.current).forEach((k) => delete undoStackRef.current[k]);
      Object.keys(redoStackRef.current).forEach((k) => delete redoStackRef.current[k]);
      setPageSyncRevision((r) => r + 1);
    };
    reset();
    notifyUndo('Version restaurée', {
      onUndo: () => {
        undo();
        reset();
      },
    });
    return true;
  };

  const handleWriteZoomReset = () => {
    setWriteZoom(DEFAULT_WRITE_ZOOM);
    setWritePan({ x: 0, y: 0 });
  };

  const adjustWriteZoom = (delta) => {
    // Zoom de toute la scène, tablette et web : la vue garde le centre de l'écran en place.
    // Sur tablette, writePan est le décalage de la feuille depuis sa place : il suit l'échelle.
    const next = Math.min(MAX_ZOOM, Math.max(minZoom, writeZoom + delta));
    const r = next / writeZoom;
    setWriteZoom(next);
    if (tabletView) setWritePan((p) => ({ x: p.x * r, y: p.y * r }));
  };

  const instrumentsActive = (currentPage?.instruments || []).length > 0;
  const chosenInstrument = currentPage?.instruments?.at(-1); // son icône va sur le bouton

  /** Instrument dont l'ancre est hors de la partie visible de la page courante : recentré sur celle-ci. */
  const placeInView = (inst) => {
    const els = [...document.querySelectorAll('[data-page-viewport]')];
    const el =
      els.find((e) => e.closest('[data-page-idx]')?.getAttribute('data-page-idx') === String(currentPageIdx)) ||
      (els.length === 1 ? els[0] : null);
    if (!el) return inst;
    const r = el.getBoundingClientRect();
    const v = visibleRectOf(el);
    const s = r.width / PAGE_W;
    if (!s || v.right - v.left < 40 || v.bottom - v.top < 40) return inst;
    const ax = r.left + inst.x * s;
    const ay = r.top + inst.y * s;
    if (ax > v.left + 40 && ax < v.right - 40 && ay > v.top + 40 && ay < v.bottom - 40) return inst;
    return {
      ...inst,
      x: Math.round(((v.left + v.right) / 2 - r.left) / s),
      y: Math.round(((v.top + v.bottom) / 2 - r.top) / s),
    };
  };

  const handleAddInstrument = (kind, sizeCm) => {
    if (deny()) return;
    pushUndo(currentPage.id, clonePageSnapshot(currentPage));
    // Un seul instrument de chaque sorte par page (les deux équerres comptent pour une).
    const existing = (currentPage.instruments || []).filter((i) => i.type !== kind);
    const inst =
      kind === 'setSquare'
        ? createSetSquare(sizeCm) // équerre : sizeCm = variante ('45' ou '30-60')
        : kind === 'compass'
          ? createCompass()
          : kind === 'protractor'
            ? createProtractor()
            : createRuler(sizeCm);
    // Scène zoomée : un instrument posé hors de la partie visible y est ramené.
    const placed = placeInView(inst);
    handlePageUpdate(currentPage.id, { instruments: [...existing, placed] });
    setTool('pen');
  };

  const handleExport = async () => {
    try {
      toast.loading('Export PDF…', { id: 'export' });
      const { exportNotebookToPdf } = await import('../lib/exportNotebookPdf');
      await exportNotebookToPdf(notebook);
      toast.success('PDF exporté', { id: 'export' });
    } catch {
      toast.error('Échec de l\'export', { id: 'export' });
    }
  };


  const handleExportSenote = async () => {
    try {
      toast.loading('Export .senote…', { id: 'export' });
      const { exportNotebookToSenote } = await import('../lib/senoteTransfer');
      const { missing } = await exportNotebookToSenote(notebook, { folderPath: pathNames(folders, notebook.folderId ?? null) });
      toast.success('Fichier .senote exporté', { id: 'export' });
      if (missing) toast.warning(`${missing} image(s) absente(s) de cet appareil, non incluses.`);
    } catch {
      toast.error('Échec de l\'export', { id: 'export' });
    }
  };

  zoomKeysRef.current = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.target?.closest?.('input, textarea, [contenteditable="true"]')) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      adjustWriteZoom(0.2);
    } else if (e.key === '-') {
      e.preventDefault();
      adjustWriteZoom(-0.2);
    } else if (e.key === '0') {
      e.preventDefault();
      handleWriteZoomReset();
    }
  };


  const toolbar = (
    <Toolbar
      tool={tool}
      setTool={setTool}
      colorFavorites={shownColors}
      thicknessFavorites={thicknessFavorites}
      onSelectColor={(t, i) => updateColors((st) => withSelected(st, t, i))}
      onReplaceColor={(t, i, value) => updateColors((st) => withFavoriteValue(st, t, i, value))}
      onSelectThickness={(t, i) => updateThickness((st) => withSelected(st, t, i))}
      onSetThickness={(t, i, value) => updateThickness((st) => withFavoriteValue(st, t, i, value))}
      onAddInstrument={handleAddInstrument}
      instrumentsActive={instrumentsActive}
      chosenInstrument={chosenInstrument}
      onInsert={!locked && !exam ? () => setInsertOpen(true) : undefined}
    />
  );

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-ui-canvas text-ui-label [.tablet-shell_&]:h-auto [.tablet-shell_&]:min-h-0 [.tablet-shell_&]:flex-1">
      <HandwritingSheet state={hw} onChangeText={(text) => setHw((s) => (s ? { ...s, text } : s))} onReplace={() => applyHw(true)} onAdd={() => applyHw(false)} onClose={closeHw} onRetry={() => hw && runTranscription(hw)} />
      <InsertSheet open={insertOpen} onClose={() => setInsertOpen(false)} page={currentPage} actions={insertActions} />
      <div className="relative flex flex-1 min-h-0">
        {/* Barres translucides posées par-dessus la page (spec section 3). */}
        <div ref={barsRef} className="absolute inset-x-0 top-0 z-40">
          {exam ? (
            <ExamBar
              session={exam}
              busy={finishing}
              onFinish={finishExam}
              onExpire={finishExam}
              onAbandon={abandonExam}
              subjectOpen={subjectOpen && !splitTucked}
              onToggleSubject={toggleSubject}
            />
          ) : (
            <OpenNotebookTabBar activeId={id} alwaysShow />
          )}
          <EditorBars
            title={notebook.title}
            onRename={renameNotebook}
            pageIndex={currentPageIdx}
            pageCount={pages.length}
            sectionTitle={sections.length > 1 ? sectionOfPage(currentPage?.id)?.title : null}
            pagesOpen={sidebarOpen}
            onTogglePages={() => setSidebarOpen((v) => !v)}
            tools={locked ? <LockedNotice viewer={viewerOnly} onUpgrade={() => openPremium('locked')} /> : toolbar}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onAddPage={() => handleAddPage(undefined, 'after')}
            onAddPageOptions={() => {
              setAddPageMode('after');
              setAddPageOpen(true);
            }}
            onExport={handleExport}
            onExportSenote={handleExportSenote}
            onShareToFriend={friendsEnabled ? () => openShare({ type: 'notebook', notebook }) : undefined}
            onInvite={
              collabEnabled && notebook
                ? { label: notebook.collab && notebook.collab.role !== 'owner' ? 'Membres du cahier' : 'Inviter un ami', action: () => openInvite(notebook) }
                : undefined
            }
            presence={peopleHere.length ? <PresenceFaces people={peopleHere.map((p) => ({ ...p, hint: `page ${Math.max(1, pages.findIndex((x) => x.id === p.page) + 1)}` }))} size={28} className="ml-1 shrink-0" /> : null}
            onNotebookStyle={() => setNotebookTemplateOpen(true)}
            onClearPage={locked ? undefined : () => setClearTarget(currentPage?.id)}
            canClearPage={Boolean(clearable(currentPage))}
            onGoToPage={() => setGoToPageOpen(true)}
            onOpenSettings={openSettings}
            focus={Boolean(exam)}
            seniaOpen={seniaOpen}
            onSearch={() => setSheet('search')}
            onRevise={seniaEnabled && !notebook.devoir ? () => setSheet('revision') : undefined}
            onAudio={() => setSheet('audio')}
            onVersions={notebook.collab || locked ? undefined : () => setSheet('versions')}
            onToggleSenia={seniaEnabled ? () => setSeniaOpen((v) => !v) : undefined}
            splitOpen={Boolean(splitReference) && !exam}
            onSplit={exam ? undefined : () => setSplitPickerOpen(true)}
          />
        </div>

        {seniaEnabled ? (
        <SeniaPanel
          open={seniaOpen}
          onOpenChange={setSeniaOpen}
          top={barsHeight}
          wide={wideLayout}
          onAttachPage={() => snapshotPage(currentPage)}
        />
        ) : null}

        <PagesPanel
          open={sidebarOpen}
          onOpenChange={setSidebarOpen}
          top={barsHeight}
          wide={wideLayout}
          pages={pages}
          sectionStarts={sectionStarts}
          currentIndex={currentPageIdx}
          onGo={handleSidebarPage}
          onInsert={handleInsertFromPanel}
          onStyle={(page) => setPageStyleTarget(page)}
          onClear={locked ? undefined : (page) => setClearTarget(page.id)}
          canClear={(page, idx) => Boolean(clearable(page, idx))}
          onDelete={handleDeletePage}
        />

        <LassoContext.Provider value={lassoActions}>
        <Workspace topInset={barsHeight}>
        <div ref={viewAreaRef} className="relative flex-1 flex flex-col min-w-0 min-h-0">
          {tabletView ? (
            // APK : une seule page en mémoire à la fois pour éviter les crashs WebView
            <NativeSinglePageView
              page={currentPage}
              prevPage={pages[currentPageIdx - 1]}
              nextPage={pages[currentPageIdx + 1]}
              pages={pages}
              pageIndex={currentPageIdx}
              pageCount={pages.length}
              onTurnPage={handlePageChange}
              autoAddPage={settings.autoAddPage && !locked}
              onAutoAddPage={() => {
                const last = pages[pages.length - 1];
                handleAutoAddPage(
                  (isPdfPage(last) ? 'blank' : last?.template) || notebook.pageTemplate || 'blank'
                );
              }}
              tool={locked || finishing ? 'view' : tool}
              color={color}
              thickness={thickness}
              onPageUpdate={handlePageUpdate}
              pushUndo={pushUndo}
              writeZoom={writeZoom}
              onWriteZoomChange={setWriteZoom}
              writePan={writePan}
              onWritePanChange={setWritePan}
              stylusOnly={settings.stylusOnly !== false}
              pageSyncRevision={pageSyncRevision}
              turnDirection={settings.pageTurnDirection}
              topInset={barsHeight}
              minZoom={minZoom}
            />
          ) : (
            <PdfDocumentView
              key={id}
              notebook={notebook}
              pages={pages}
              currentPageIdx={currentPageIdx}
              onPageChange={handlePageChange}
              onRegisterScrollToPage={(fn) => {
                scrollToPageRef.current = fn;
              }}
              scrollDirection={settings.scrollDirection}
              autoAddPage={settings.autoAddPage && !locked}
              onAutoAddPage={handleAutoAddPage}
              tool={locked || finishing ? 'view' : tool}
              color={color}
              thickness={thickness}
              onPageUpdate={handlePageUpdate}
              pushUndo={pushUndo}
              writeZoom={writeZoom}
              onWriteZoomChange={setWriteZoom}
              stylusOnly={settings.stylusOnly !== false}
              pageSyncRevision={pageSyncRevision}
              topInset={barsHeight}
              minZoom={minZoom}
              onWholePageZoomChange={setWholePageZoom}
            />
          )}
          <DevoirBar
            devoir={exam ? null : notebook.devoir}
            onSubject={!exam && notebook.sujet ? toggleSubject : null}
            subjectOpen={subjectOpen && !splitTucked}
          />
          {exam ? null : (
            <AudioBar
              notebookId={id}
              pages={pages}
              top={barsHeight}
              sheetOpen={sheet === 'audio'}
              onSheetOpenChange={sheetProps('audio').onOpenChange}
              canRecord={!locked}
              onPage={(pageId) => {
                const idx = pages.findIndex((p) => p.id === pageId);
                if (idx >= 0 && idx !== currentPageIdx) handleSidebarPage(idx);
              }}
            />
          )}
          <FloatingPills zoom={writeZoom} onResetZoom={handleWriteZoomReset} />
          {/* Pendant une épreuve, son propre chrono suffit. Sous SeNia, les boutons flottants couvriraient ses commandes. */}
          <PomodoroPill notebookId={id} top={barsHeight} hidden={Boolean(exam) || (seniaEnabled && seniaOpen)} />
          {/* Calculatrice : sous la pastille, déplaçable, visible aussi en épreuve. */}
          <div className="absolute right-3 z-30" style={{ top: barsHeight + 62 }}>
            <CalculatorLauncher hidden={seniaEnabled && seniaOpen} />
          </div>
        </div>
        </Workspace>
        </LassoContext.Provider>
      </div>

      {exam ? null : (
        <>
          <NotebookSearchSheet
            {...sheetProps('search')}
            notebookId={id}
            pages={pages}
            live={isSeniaLive(authUser)}
            seniaEnabled={seniaEnabled && !notebook.devoir}
            initialQuery={askedQuery}
            onGo={showFound}
          />
          {seniaEnabled ? (
            <RevisionSheet {...sheetProps('revision')} notebook={notebook} pages={pages} pageIndex={currentPageIdx} live={isSeniaLive(authUser)} />
          ) : null}
          <VersionsSheet {...sheetProps('versions')} notebook={notebook} onRestore={handleRestoreVersion} />
        </>
      )}

      <SplitPicker open={splitPickerOpen} onOpenChange={setSplitPickerOpen} currentNotebookId={id} />

      <PageTemplateSheet
        open={addPageOpen}
        onOpenChange={setAddPageOpen}
        title="Ajouter une page"
        description={
          addPageMode === 'before'
            ? `Avant la page ${currentPageIdx + 1}`
            : addPageMode === 'after'
              ? `Après la page ${currentPageIdx + 1}`
              : 'À la fin du cahier'
        }
        position={addPageMode}
        onPositionChange={setAddPageMode}
        selected={isPdfPage(currentPage) ? 'blank' : currentPage?.template || notebook.pageTemplate}
        confirmLabel="Ajouter"
        onSelect={(tpl) => handleAddPage(tpl)}
      />

      <PageTemplateSheet
        open={notebookTemplateOpen}
        onOpenChange={setNotebookTemplateOpen}
        title="Papier du cahier"
        description="Toutes les pages changent de papier, sauf les PDF. Ce que tu as écrit ne bouge pas."
        selected={notebook.pageTemplate}
        onSelect={(tpl) => {
          setNotebookTemplateOpen(false);
          if (deny()) return;
          const undo = setNotebookTemplate(notebook.id, tpl);
          notifyUndo(`Papier « ${paperName(tpl)} » appliqué à tout le cahier`, { onUndo: undo });
        }}
      />

      <PageTemplateSheet
        open={Boolean(pageStyleTarget)}
        onOpenChange={(open) => !open && setPageStyleTarget(null)}
        title={
          pageStyleTarget
            ? `Papier de la page ${pages.findIndex((p) => p.id === pageStyleTarget.id) + 1}`
            : 'Papier de la page'
        }
        description="Ce que tu as écrit ne bouge pas."
        selected={pageStyleTarget?.template}
        onSelect={(tpl) => {
          const styleSection = pageStyleTarget ? sectionOfPage(pageStyleTarget.id) : null;
          if (!deny() && pageStyleTarget && styleSection) {
            setPageTemplate(notebook.id, styleSection.id, pageStyleTarget.id, tpl);
          }
          setPageStyleTarget(null);
        }}
      />

      <ConfirmDialog
        open={clearIndex >= 0}
        onOpenChange={(open) => !open && setClearTarget(null)}
        title={`Effacer la page ${clearIndex + 1} ?`}
        description={[
          ownsPage
            ? `Tout ce qui est posé dessus sera effacé${notebook.collab ? ', pour tous les membres' : ''} : écriture, textes, images, caches et instruments.`
            : 'Seulement ce que tu as écrit ou posé sera effacé. Ce que les autres ont fait reste.',
          isPdfPage(pages[clearIndex]) ? 'La page et son document restent.' : 'La page et son papier restent.',
          'Tu pourras annuler.',
        ].join(' ')}
        confirmLabel="Effacer la page"
        onConfirm={clearPage}
      />

      <TextPromptDialog
        open={goToPageOpen}
        onOpenChange={setGoToPageOpen}
        title="Aller à la page"
        label={`Numéro de page (1 à ${pages.length})`}
        initialValue={String(currentPageIdx + 1)}
        confirmLabel="Aller"
        onConfirm={(value) => {
          const n = parseInt(value, 10);
          if (Number.isFinite(n)) handleSidebarPage(Math.min(pages.length, Math.max(1, n)) - 1);
        }}
      />

      {settingsDialog}
    </div>
  );
};

export default NotebookEditor;
