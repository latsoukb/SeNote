import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getAllNotebookPages } from '../lib/notebookSections';
import { renderNotebookPage } from '../lib/split/notebookPages';
import {
  clampPage,
  clampProportion,
  clampZoom,
  loadSplitPrefs,
  rememberDocument,
  saveSplitPrefs,
} from '../lib/split/splitPrefs';

/**
 * Mode Split : un document (ou une vidéo) ouvert à côté du cahier, côte à côte par défaut.
 * Disposition : accrochée (volet), flottante (fenêtre déplaçable) ou rangée (languette sur un bord).
 * L'état vit ici, au-dessus des routes : la page lue, le zoom et la disposition survivent à la
 * rotation, au plein écran et au passage d'un cahier à l'autre. Rien ici n'écrit dans un cahier.
 */
const SplitContext = createContext(null);

export const SplitProvider = ({ children }) => {
  const [prefs, setPrefs] = useState(loadSplitPrefs);
  const [reference, setReference] = useState(null); // { doc, pages: string[] } ou { doc, video }
  const [page, setPageRaw] = useState(0);
  const [zoom, setZoomRaw] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    saveSplitPrefs(prefs);
  }, [prefs]);

  const patchPrefs = useCallback((patch) => setPrefs((p) => ({ ...p, ...patch })), []);

  // La position de lecture suit le document : fermer puis rouvrir revient à la même page.
  const docId = reference?.video ? null : reference?.doc.id;
  useEffect(() => {
    if (!docId) return;
    setPrefs((p) => {
      const prev = p.positions[docId];
      if (prev && prev.page === page && prev.zoom === zoom) return p;
      return { ...p, positions: { ...p.positions, [docId]: { page, zoom } } };
    });
  }, [docId, page, zoom]);

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  // Ouvrir un document : il s'affiche accroché (à côté), sauf si on l'avait flottant.
  const showAfterOpen = (p) => (p.view === 'tab' ? { ...p, view: 'docked' } : p);

  const openReference = useCallback((doc, pages) => {
    const saved = prefsRef.current.positions[doc.id];
    setPageRaw(clampPage(saved?.page ?? 0, pages.length));
    setZoomRaw(clampZoom(saved?.zoom ?? 1));
    setReference({ doc: { id: doc.id, titre: doc.titre, fichier: doc.fichier, pages: doc.pages, matiere: doc.matiere }, pages });
    setFullscreen(false);
    setPrefs((p) => ({ ...showAfterOpen(p), recents: rememberDocument(p.recents, doc) }));
  }, []);

  // Vidéo : lien YouTube / Vimeo reconnu, ou fichier du téléphone lu sur place (jamais envoyé).
  const openVideo = useCallback((video) => {
    setPageRaw(0);
    setZoomRaw(1);
    setReference({ doc: { id: `video:${video.id}`, titre: video.titre, kind: 'video' }, pages: [], video });
    setFullscreen(false);
    setPrefs((p) => showAfterOpen(p));
  }, []);

  // Second cahier (lecture seule) : pages dessinées une à une, en arrière-plan, de la première à la dernière.
  const openPageSet = useCallback((doc, source) => {
    const saved = prefsRef.current.positions[doc.id];
    setPageRaw(clampPage(saved?.page ?? 0, source.length));
    setZoomRaw(clampZoom(saved?.zoom ?? 1));
    setReference({ doc, pages: source.map(() => ''), source });
    setFullscreen(false);
    setPrefs((p) => showAfterOpen(p));
  }, []);

  const openNotebook = useCallback(
    (notebook) =>
      openPageSet({ id: `notebook:${notebook.id}`, titre: notebook.title || 'Cahier', kind: 'notebook' }, getAllNotebookPages(notebook)),
    [openPageSet]
  );

  /** Sujet d'une épreuve : les `count` premières pages du cahier d'examen, en lecture seule. */
  const openSubject = useCallback(
    (notebook, count) =>
      openPageSet({ id: `subject:${notebook.id}`, titre: 'Sujet', kind: 'subject' }, getAllNotebookPages(notebook).slice(0, count)),
    [openPageSet]
  );

  const notebookSource = reference?.source;
  useEffect(() => {
    if (!notebookSource) return undefined;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < notebookSource.length && !cancelled; i++) {
        const url = await renderNotebookPage(notebookSource[i]).catch(() => '');
        if (cancelled) return;
        setReference((r) => (r && r.source === notebookSource ? { ...r, pages: r.pages.map((p, j) => (j === i ? url : p)) } : r));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notebookSource]);

  const closeReference = useCallback(() => {
    setReference(null);
    setFullscreen(false);
  }, []);

  // Le fichier local n'est libéré que quand on ferme ou qu'on passe à autre chose.
  const objectUrl = reference?.video?.objectUrl;
  useEffect(() => () => objectUrl && URL.revokeObjectURL(objectUrl), [objectUrl]);

  const count = reference?.pages.length || 0;
  const setPage = useCallback((n) => setPageRaw(clampPage(n, count)), [count]);
  const setZoom = useCallback((z) => setZoomRaw(clampZoom(z)), []);

  const value = useMemo(
    () => ({
      reference,
      page,
      zoom,
      fullscreen,
      proportion: prefs.proportion,
      swapped: prefs.swapped,
      mode: prefs.mode,
      view: prefs.view,
      float: prefs.float,
      recents: prefs.recents,
      openReference,
      openVideo,
      openNotebook,
      openSubject,
      closeReference,
      setPage,
      setZoom,
      setFullscreen,
      setProportion: (p) => patchPrefs({ proportion: clampProportion(p) }),
      toggleSwap: () => setPrefs((p) => ({ ...p, swapped: !p.swapped })),
      setMode: (mode) => patchPrefs({ mode }),
      /** Accroché d'un côté (« left » : document à gauche ; « right » : à droite). */
      dockTo: (side) => patchPrefs({ view: 'docked', swapped: side === 'right' }),
      /** Fenêtre flottante, à cette position (rectangle en px). */
      floatAt: (float) => patchPrefs({ view: 'floating', float }),
      /** Rangé : languette sur le bord du panneau accroché. */
      hidePane: () => patchPrefs({ view: 'tab' }),
      showPane: () => patchPrefs({ view: 'docked' }),
    }),
    [reference, page, zoom, fullscreen, prefs, openReference, openVideo, openNotebook, openSubject, closeReference, setPage, setZoom, patchPrefs]
  );

  return <SplitContext.Provider value={value}>{children}</SplitContext.Provider>;
};

export const useSplit = () => {
  const ctx = useContext(SplitContext);
  if (!ctx) throw new Error('useSplit must be used inside SplitProvider');
  return ctx;
};
