import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  clampPage,
  clampProportion,
  clampZoom,
  loadSplitPrefs,
  rememberDocument,
  saveSplitPrefs,
} from '../lib/split/splitPrefs';

/**
 * Mode Split : un document de référence ouvert à côté du cahier.
 * L'état vit ici (au-dessus des routes) pour que la page lue, le zoom et la fenêtre survivent
 * aux changements de disposition (rotation), au plein écran et au passage d'un cahier à l'autre.
 * Le document est en lecture seule : rien ici n'écrit dans un cahier.
 */
const SplitContext = createContext(null);

export const SplitProvider = ({ children }) => {
  const [prefs, setPrefs] = useState(loadSplitPrefs);
  const [reference, setReference] = useState(null); // { doc, pages: string[] }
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

  const openReference = useCallback((doc, pages) => {
    const saved = prefsRef.current.positions[doc.id];
    setPageRaw(clampPage(saved?.page ?? 0, pages.length));
    setZoomRaw(clampZoom(saved?.zoom ?? 1));
    setReference({ doc: { id: doc.id, titre: doc.titre, fichier: doc.fichier, pages: doc.pages, matiere: doc.matiere }, pages });
    setFullscreen(false);
    // Une fenêtre rangée se rouvre quand on ouvre un document.
    setPrefs((p) => ({
      ...p,
      recents: rememberDocument(p.recents, doc),
      pip: p.pip?.dock ? { ...p.pip, dock: null } : p.pip,
    }));
  }, []);

  // Vidéo : lien YouTube / Vimeo reconnu, ou fichier du téléphone lu sur place (jamais envoyé).
  const openVideo = useCallback((video) => {
    setPageRaw(0);
    setZoomRaw(1);
    setReference({ doc: { id: `video:${video.id}`, titre: video.titre, kind: 'video' }, pages: [], video });
    setFullscreen(false);
    setPrefs((p) => (p.pip?.dock ? { ...p, pip: { ...p.pip, dock: null } } : p));
  }, []);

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
      pip: prefs.pip,
      recents: prefs.recents,
      openReference,
      openVideo,
      closeReference,
      setPage,
      setZoom,
      setFullscreen,
      setProportion: (p) => patchPrefs({ proportion: clampProportion(p) }),
      toggleSwap: () => setPrefs((p) => ({ ...p, swapped: !p.swapped })),
      setMode: (mode) => patchPrefs({ mode }),
      setPip: (pip) => patchPrefs({ pip }),
    }),
    [reference, page, zoom, fullscreen, prefs, openReference, openVideo, closeReference, setPage, setZoom, patchPrefs]
  );

  return <SplitContext.Provider value={value}>{children}</SplitContext.Provider>;
};

export const useSplit = () => {
  const ctx = useContext(SplitContext);
  if (!ctx) throw new Error('useSplit must be used inside SplitProvider');
  return ctx;
};
