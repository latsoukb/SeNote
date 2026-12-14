import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Plus, Trash2, LayoutTemplate } from 'lucide-react';
import { Button } from '../components/ui/button';
import { useNotes } from '../context/NotesContext';
import { useSettings } from '../context/SettingsContext';
import { PAGE_TEMPLATES, COVER_TEMPLATES } from '../mock/mock';
import { isPdfPage } from '../lib/pageTemplates';
import Toolbar from '../components/Toolbar';
import PdfDocumentView from '../components/PdfDocumentView';
import NativeSinglePageView from '../components/NativeSinglePageView';
import PageTemplatePreview from '../components/PageTemplatePreview';
import { isNativeApp, isKioskApp } from '../lib/platform';
import PageLiveThumbnail from '../components/PageLiveThumbnail';
import { useSettingsLauncher } from '../components/TabletShell';
import EditorBars from '../components/editor/EditorBars';
import FloatingPills from '../components/editor/FloatingPills';
import PageTemplateSheet from '../components/editor/PageTemplateSheet';
import TextPromptDialog from '../components/ui/text-prompt-dialog';
import OpenNotebookTabBar from '../components/OpenNotebookTabBar';
import { useOpenNotebooks } from '../context/OpenNotebooksContext';
import { getNotebookSections } from '../lib/notebookSections';
import { clampPageIdx } from '../lib/notebookSession';
import { createRuler, createSetSquare } from '../lib/instrumentSnap';
import { clampPan, focalPan } from '../lib/inkEngine';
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../components/ui/popover';
import { toast } from 'sonner';

const NotebookEditor = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const {
    getNotebook,
    updateNotebook,
    addPage,
    insertPageAt,
    deletePage,
    updatePage,
    setPageTemplate,
    setNotebookTemplate,
  } = useNotes();

  const {
    openNotebook,
    getNotebookSession,
    updateNotebookSession,
    getUndoStacks,
  } = useOpenNotebooks();
  const notebook = getNotebook(id);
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
  const [pageTemplateOpen, setPageTemplateOpen] = useState(null);
  const [goToPageOpen, setGoToPageOpen] = useState(false);
  const [scrollActivity, setScrollActivity] = useState(0);
  const [barsHeight, setBarsHeight] = useState(0);
  const barsRef = useRef(null);
  const scrollTickRef = useRef(0);
  const { openSettings, settingsDialog } = useSettingsLauncher();

  const [tool, setTool] = useState('pen');
  const [colorFavorites, setColorFavorites] = useState(loadColorFavorites);
  const [thicknessFavorites, setThicknessFavorites] = useState(loadThicknessFavorites);

  /** Met à jour les favoris de couleur et les enregistre. */
  const updateColors = useCallback((fn) => {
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

  const color = colorForTool(colorFavorites, tool);
  const thickness = thicknessForTool(thicknessFavorites, tool);
  const [writeZoom, setWriteZoom] = useState(
    () => initialSession?.writeZoom ?? DEFAULT_WRITE_ZOOM
  );
  const [writePan, setWritePan] = useState(
    () => initialSession?.writePan ?? { x: 0, y: 0 }
  );

  const undoStackRef = useRef({});
  const redoStackRef = useRef({});
  const [pageSyncRevision, setPageSyncRevision] = useState(
    () => initialSession?.pageSyncRevision ?? 0
  );

  const scrollToPageRef = useRef(null);
  const sessionLiveRef = useRef({});

  const currentSection = sections[0] || null;
  const pages = currentSection?.pages || [];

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
    setPageTemplateOpen(null);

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
      if (!notebook || !currentSection) return;
      const newIdx = pages.length;
      addPage(notebook.id, currentSection.id, template);
      setCurrentPageIdx(newIdx);
    },
    [addPage, notebook, currentSection, pages.length]
  );

  const currentPage = pages[currentPageIdx] || pages[0];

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

  if (!notebook) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-slate-500 mb-4">Cahier introuvable</p>
          <Button asChild>
            <Link to="/">Retour à la bibliothèque</Link>
          </Button>
        </div>
      </div>
    );
  }

  const renameNotebook = (title) => updateNotebook(notebook.id, { title });

  /** Ajoute une page ; sans `template`, reprend celui de la page courante (PDF → vierge). */
  const handleAddPage = (template, mode = addPageMode) => {
    const tpl =
      template ||
      (isPdfPage(currentPage) ? 'blank' : currentPage?.template) ||
      notebook.pageTemplate ||
      'blank';

    if (!currentSection) return;

    let newIdx;
    if (mode === 'end') {
      addPage(notebook.id, currentSection.id, tpl);
      newIdx = pages.length;
    } else if (mode === 'before') {
      insertPageAt(notebook.id, currentSection.id, currentPageIdx, tpl);
      newIdx = currentPageIdx;
    } else {
      insertPageAt(notebook.id, currentSection.id, currentPageIdx + 1, tpl);
      newIdx = currentPageIdx + 1;
    }
    setCurrentPageIdx(newIdx);
    setWritePan({ x: 0, y: 0 });
    setAddPageOpen(false);
    // La pastille « 4 / 12 » confirme l'ajout ; on amène la nouvelle page à l'écran.
    setTimeout(() => scrollToPageRef.current?.(newIdx), 60);
  };

  const handleDeletePage = (pageId) => {
    if (!currentSection) return;
    if (pages.length <= 1) {
      toast.error('Vous ne pouvez pas supprimer la dernière page');
      return;
    }
    deletePage(notebook.id, currentSection.id, pageId);
    setCurrentPageIdx((idx) => Math.max(0, idx - 1));
    toast('Page déplacée vers la corbeille');
  };

  const handlePageUpdate = (pageId, patch) => {
    if (!currentSection) return;
    updatePage(notebook.id, currentSection.id, pageId, patch);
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
  });

  const handleUndo = () => {
    const stack = undoStackRef.current[currentPage.id] || [];
    if (stack.length === 0) return;
    const prev = stack.pop();
    const redo = redoStackRef.current[currentPage.id] || [];
    redo.push(clonePageSnapshot(currentPage));
    redoStackRef.current[currentPage.id] = redo;
    handlePageUpdate(currentPage.id, clonePageSnapshot(prev));
    setPageSyncRevision((r) => r + 1);
  };

  const handleRedo = () => {
    const redo = redoStackRef.current[currentPage.id] || [];
    if (redo.length === 0) return;
    const next = redo.pop();
    const stack = undoStackRef.current[currentPage.id] || [];
    stack.push(clonePageSnapshot(currentPage));
    undoStackRef.current[currentPage.id] = stack;
    handlePageUpdate(currentPage.id, clonePageSnapshot(next));
    setPageSyncRevision((r) => r + 1);
  };

  const handleWriteZoomReset = () => {
    setWriteZoom(DEFAULT_WRITE_ZOOM);
    setWritePan({ x: 0, y: 0 });
  };

  const adjustWriteZoom = (delta) => {
    const viewport = document.querySelector('[data-page-viewport]');
    const viewW = viewport?.clientWidth || 700;
    const viewH = viewport?.clientHeight || 990;
    const focalX = viewW / 2;
    const focalY = viewH / 2;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, writeZoom + delta));
    if (next <= MIN_ZOOM) {
      setWriteZoom(MIN_ZOOM);
      setWritePan({ x: 0, y: 0 });
      return;
    }
    const rawPan = focalPan(focalX, focalY, writePan, writeZoom, next);
    setWritePan(clampPan(rawPan, next, viewW, viewH));
    setWriteZoom(next);
  };

  const instrumentsActive = (currentPage?.instruments || []).length > 0;

  const handleAddInstrument = (kind, sizeCm) => {
    pushUndo(currentPage.id, clonePageSnapshot(currentPage));
    const existing = (currentPage.instruments || []).filter((i) => {
      if (kind === 'ruler') return i.type !== 'ruler';
      if (kind === 'setSquare') return i.type !== 'setSquare';
      return true;
    });
    const inst =
      kind === 'setSquare' ? createSetSquare(sizeCm) : createRuler(sizeCm);
    handlePageUpdate(currentPage.id, { instruments: [...existing, inst] });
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

  const coverGradient =
    COVER_TEMPLATES.find((c) => c.id === notebook.cover)?.gradient || COVER_TEMPLATES[0].gradient;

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

  const handleViewerScroll = () => {
    // Réaffiche la pastille « 3 / 12 » pendant le défilement (au plus ~4 fois par seconde).
    const now = Date.now();
    if (now - scrollTickRef.current < 250) return;
    scrollTickRef.current = now;
    setScrollActivity((n) => n + 1);
  };

  const toolbar = (
    <Toolbar
      tool={tool}
      setTool={setTool}
      colorFavorites={colorFavorites}
      thicknessFavorites={thicknessFavorites}
      onSelectColor={(t, i) => updateColors((st) => withSelected(st, t, i))}
      onReplaceColor={(t, i, value) => updateColors((st) => withFavoriteValue(st, t, i, value))}
      onSelectThickness={(t, i) => updateThickness((st) => withSelected(st, t, i))}
      onSetThickness={(t, i, value) => updateThickness((st) => withFavoriteValue(st, t, i, value))}
      onAddInstrument={handleAddInstrument}
      instrumentsActive={instrumentsActive}
    />
  );

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-ui-canvas text-ui-label [.tablet-shell_&]:h-auto [.tablet-shell_&]:min-h-0 [.tablet-shell_&]:flex-1">
      <div className="relative flex flex-1 min-h-0">
        {/* Barres translucides posées par-dessus la page (spec section 3). */}
        <div ref={barsRef} className="absolute inset-x-0 top-0 z-40">
          <OpenNotebookTabBar activeId={id} />
          <EditorBars
            title={notebook.title}
            onRename={renameNotebook}
            onBack={() => navigate('/')}
            pagesOpen={sidebarOpen}
            onTogglePages={() => setSidebarOpen((v) => !v)}
            tools={toolbar}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onAddPage={() => handleAddPage(undefined, 'after')}
            onAddPageOptions={() => {
              setAddPageMode('after');
              setAddPageOpen(true);
            }}
            onExport={handleExport}
            onNotebookStyle={() => setNotebookTemplateOpen(true)}
            onGoToPage={() => setGoToPageOpen(true)}
            onOpenSettings={openSettings}
          />
        </div>

        {sidebarOpen && (
          <aside
            className="w-56 border-r border-slate-200 dark:border-chrome-800 bg-slate-50 dark:bg-chrome-900/50 flex flex-col shrink-0"
            style={{ paddingTop: barsHeight }}
          >
            <div className="h-24 cover-shine relative" style={{ background: coverGradient }}>
              <div className="cover-spine" />
              <div className="absolute inset-0 p-3 flex items-end">
                <p className="text-white text-sm font-medium drop-shadow line-clamp-2">
                  {notebook.title}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-chrome-800 gap-1">
              <span className="text-xs uppercase tracking-wide font-medium text-slate-500">
                Pages
              </span>
              <div className="flex items-center gap-0.5">
              <button
                type="button"
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-chrome-800"
                aria-label="Style de page du cahier"
                title="Appliquer un style à tout le cahier"
                onClick={() => setNotebookTemplateOpen(true)}
              >
                <LayoutTemplate className="w-4 h-4" />
              </button>
              <button
                type="button"
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-chrome-800"
                aria-label="Ajouter une page"
                onClick={() => setAddPageOpen(true)}
              >
                <Plus className="w-4 h-4" />
              </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto thin-scroll p-3 space-y-3">
              {pages.map((p, idx) => (
                <div key={p.id} className="group relative">
                  <button
                    onClick={() => handleSidebarPage(idx)}
                    className={`w-full aspect-[3/4] rounded-md bg-white dark:bg-slate-100 border-2 transition-all overflow-hidden ${
                      idx === currentPageIdx
                        ? 'border-brand-600 shadow-md'
                        : 'border-slate-200 dark:border-chrome-700 hover:border-slate-400'
                    }`}
                  >
                    <PageLiveThumbnail page={p} />
                  </button>
                  <p className="text-[11px] text-center mt-1 text-slate-500">{idx + 1}</p>
                  <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    {isPdfPage(p) ? (
                      <span className="px-1.5 py-0.5 rounded bg-brand-600/90 text-white text-[9px] font-medium">
                        PDF
                      </span>
                    ) : (
                    <Popover
                      open={pageTemplateOpen === p.id}
                      onOpenChange={(open) => setPageTemplateOpen(open ? p.id : null)}
                    >
                      <PopoverTrigger asChild>
                        <button
                          onClick={(e) => e.stopPropagation()}
                          className="p-1 rounded bg-white/90 dark:bg-chrome-800/90 text-slate-600"
                          aria-label="Changer le style de page"
                          title="Style de cette page"
                        >
                          <LayoutTemplate className="w-3 h-3" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-72" onClick={(e) => e.stopPropagation()}>
                        <p className="text-xs font-medium text-slate-500 mb-3">Style de la page {idx + 1}</p>
                        <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto thin-scroll pr-1">
                          {PAGE_TEMPLATES.map((t) => (
                            <PageTemplatePreview
                              key={t.id}
                              template={t}
                              size="sm"
                              selected={p.template === t.id}
                              onClick={() => {
                                setPageTemplate(notebook.id, currentSection.id, p.id, t.id);
                                setPageTemplateOpen(null);
                                toast.success(`Page ${idx + 1} : ${t.name}`);
                              }}
                            />
                          ))}
                        </div>
                      </PopoverContent>
                    </Popover>
                    )}
                    {pages.length > 1 && (
                      <button
                        onClick={() => handleDeletePage(p.id)}
                        className="p-1 rounded bg-white/90 dark:bg-chrome-800/90 text-red-500"
                        aria-label="Supprimer la page"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        <div
          className="relative flex-1 flex flex-col min-w-0 min-h-0"
          onScrollCapture={handleViewerScroll}
        >
          {isNativeApp() ? (
            // APK : une seule page en mémoire à la fois pour éviter les crashs WebView
            <NativeSinglePageView
              page={currentPage}
              tool={tool}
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
              scrollDirection={settings.scrollDirection}
              topInset={barsHeight}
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
              autoAddPage={settings.autoAddPage}
              onAutoAddPage={handleAutoAddPage}
              tool={tool}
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
              topInset={barsHeight}
            />
          )}
          <FloatingPills
            pageIndex={currentPageIdx}
            pageCount={pages.length}
            activity={scrollActivity}
            zoom={writeZoom}
            onResetZoom={handleWriteZoomReset}
          />
        </div>
      </div>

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
        onSelect={(tpl) => handleAddPage(tpl)}
      />

      <PageTemplateSheet
        open={notebookTemplateOpen}
        onOpenChange={setNotebookTemplateOpen}
        title="Style de page du cahier"
        description="Le modèle choisi s’applique à toutes les pages, sauf les pages PDF."
        selected={notebook.pageTemplate}
        onSelect={(tpl) => {
          setNotebookTemplate(notebook.id, tpl);
          setNotebookTemplateOpen(false);
          const name = PAGE_TEMPLATES.find((t) => t.id === tpl)?.name || tpl;
          toast.success(`Style « ${name} » appliqué à tout le cahier`);
        }}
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
