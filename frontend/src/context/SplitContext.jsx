import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getAllNotebookPages } from '../lib/notebookSections';
import { pagesReadable } from '../lib/pageImages';
import { renderNotebookPage } from '../lib/split/notebookPages';
import {
  clampPage,
  clampZoom,
  loadSplitPrefs,
  rememberDocument,
  saveSplitPrefs,
} from '../lib/split/splitPrefs';

/**
 * Un document (ou une vidéo) ouvert sur le cahier, dans une fenêtre flottante.
 * L'état vit ici, au-dessus des routes : la page lue, le zoom, la rotation et la place de la fenêtre
 * survivent à la rotation de l'écran et au passage d'un cahier à l'autre. Rien ici n'écrit dans un cahier.
 */
const SplitContext = createContext(null);

export const SplitProvider = ({ children }) => {
  const [prefs, setPrefs] = useState(loadSplitPrefs);
  const [reference, setReference] = useState(null); // { doc, pages: string[] } ou { doc, video }
  const [page, setPageRaw] = useState(0);
  const [zoom, setZoomRaw] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [tucked, setTucked] = useState(false); // rangé sur le côté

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
      if (prev && prev.page === page && prev.zoom === zoom && (prev.rotation || 0) === rotation) return p;
      return { ...p, positions: { ...p.positions, [docId]: { page, zoom, rotation } } };
    });
  }, [docId, page, zoom, rotation]);

  // Un autre document, ou la fermeture : la fenêtre revient à l'écran.
  const shownId = reference?.doc.id;
  useEffect(() => setTucked(false), [shownId]);

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const openReference = useCallback((doc, pages) => {
    const saved = prefsRef.current.positions[doc.id];
    setPageRaw(clampPage(saved?.page ?? 0, pages.length));
    setZoomRaw(clampZoom(saved?.zoom ?? 1));
    setRotation(saved?.rotation || 0);
    setReference({ doc: { id: doc.id, titre: doc.titre, fichier: doc.fichier, pages: doc.pages, matiere: doc.matiere, lien: doc.lien }, pages });
    setPrefs((p) => ({ ...p, recents: rememberDocument(p.recents, doc) }));
  }, []);

  // Vidéo : lien YouTube / Vimeo reconnu, ou fichier du téléphone lu sur place (jamais envoyé).
  const openVideo = useCallback((video) => {
    setPageRaw(0);
    setZoomRaw(1);
    setRotation(0);
    setReference({ doc: { id: `video:${video.id}`, titre: video.titre, kind: 'video' }, pages: [], video });
  }, []);

  // Second cahier (lecture seule) : pages dessinées une à une, en arrière-plan, de la première à la dernière.
  // `recover` : relit les pages ailleurs quand leurs images ne sont plus sur l'appareil.
  const openPageSet = useCallback((doc, pages, recover = null) => {
    const saved = prefsRef.current.positions[doc.id];
    setPageRaw(recover ? saved?.page || 0 : clampPage(saved?.page ?? 0, pages.length));
    setZoomRaw(clampZoom(saved?.zoom ?? 1));
    setRotation(saved?.rotation || 0);
    // Une copie : rouvrir le même document (retour dans le cahier) doit le redessiner.
    setReference({ doc, pages: pages.map(() => ''), source: { pages: [...pages], recover } });
  }, []);

  const openNotebook = useCallback(
    (notebook) =>
      openPageSet({ id: `notebook:${notebook.id}`, titre: notebook.title || 'Cahier', kind: 'notebook' }, getAllNotebookPages(notebook)),
    [openPageSet]
  );

  /**
   * Sujet d'une épreuve ou d'un devoir, en lecture seule à côté du cahier : `notebook.sujet`. Une épreuve
   * commencée avant la 2.20 l'avait dans ses `count` premières pages.
   */
  const openSubject = useCallback(
    (notebook, count = 0, recover = null) =>
      openPageSet(
        { id: `subject:${notebook.id}`, titre: notebook.sujet?.titre || 'Sujet', kind: 'subject' },
        notebook.sujet?.pages || getAllNotebookPages(notebook).slice(0, count),
        recover
      ),
    [openPageSet]
  );

  const notebookSource = reference?.source;
  useEffect(() => {
    if (!notebookSource) return undefined;
    let cancelled = false;
    const update = (change) => setReference((r) => (r && r.source === notebookSource ? { ...r, ...change(r) } : r));
    (async () => {
      let { pages } = notebookSource;
      if (!pages.length || !(await pagesReadable(pages))) {
        const found = notebookSource.recover ? await notebookSource.recover(pages).catch(() => null) : null;
        if (cancelled) return;
        if (!found?.length) {
          // Jamais une page blanche sans explication.
          update(() => ({ failed: true }));
          return;
        }
        pages = found;
        update(() => ({ pages: found.map(() => '') }));
        setPageRaw((n) => clampPage(n, found.length));
      }
      for (let i = 0; i < pages.length && !cancelled; i++) {
        const url = await renderNotebookPage(pages[i]).catch(() => '');
        if (cancelled) return;
        update((r) => ({ pages: r.pages.map((p, j) => (j === i ? url : p)) }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notebookSource]);

  const retryReference = useCallback(
    () => setReference((r) => (r?.source ? { ...r, failed: false, source: { ...r.source } } : r)),
    []
  );
  const closeReference = useCallback(() => setReference(null), []);

  // Le fichier local n'est libéré que quand on ferme ou qu'on passe à autre chose.
  const objectUrl = reference?.video?.objectUrl;
  useEffect(() => () => objectUrl && URL.revokeObjectURL(objectUrl), [objectUrl]);

  const count = reference?.pages.length || 0;
  const setPage = useCallback((n) => setPageRaw(clampPage(n, count)), [count]);
  const setZoom = useCallback((z) => setZoomRaw(clampZoom(z)), []);
  const rotate = useCallback(() => setRotation((r) => (r + 90) % 360), []);

  const value = useMemo(
    () => ({
      reference,
      page,
      zoom,
      rotation,
      rotate,
      tucked,
      setTucked,
      mode: prefs.mode,
      float: prefs.float,
      recents: prefs.recents,
      openReference,
      openVideo,
      openNotebook,
      openSubject,
      retryReference,
      closeReference,
      setPage,
      setZoom,
      setMode: (mode) => patchPrefs({ mode }),
      /** Place de la fenêtre (rectangle en px). */
      floatAt: (float) => patchPrefs({ float }),
    }),
    [reference, page, zoom, rotation, rotate, tucked, prefs, openReference, openVideo, openNotebook, openSubject, retryReference, closeReference, setPage, setZoom, patchPrefs]
  );

  return <SplitContext.Provider value={value}>{children}</SplitContext.Provider>;
};

export const useSplit = () => {
  const ctx = useContext(SplitContext);
  if (!ctx) throw new Error('useSplit must be used inside SplitProvider');
  return ctx;
};
