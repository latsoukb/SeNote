import { useEffect, useState } from 'react';
import { scopedKey } from './accountScope';

/**
 * Images de pages (PDF importés, documents de la Bibliothèque) stockées hors
 * des données des cahiers, dans IndexedDB (ADR 0002). Une page garde
 * `pdfBackground: "img:<id>"` ; l'ancien format `data:` reste lisible.
 */
const dbName = () => scopedKey('senote-page-images'); // propre à chaque compte (édition publique)
/** Émis quand une image arrive depuis le compte (autre appareil) : les pages se rafraîchissent. */
export const PAGE_IMAGE_READY_EVENT = 'senote:page-image-ready';
const STORE = 'images';
/** PDF d'origine des documents importés (export PDF net, décision 1). */
const SOURCES = 'sources';
const REF_PREFIX = 'img:';
/** Place gardée libre sur l'appareil après un import (octets). */
const SAFETY_MARGIN = 30 * 1024 * 1024;

export const isPageImageRef = (src) => typeof src === 'string' && src.startsWith(REF_PREFIX);
const refId = (ref) => ref.slice(REF_PREFIX.length);

const urlCache = new Map();
let dbPromise = null;
let openedName = null;
const openDb = () => {
  const name = dbName();
  if (dbPromise && openedName === name) return dbPromise;
  // Changement de compte : on repart de la base de ce compte, sans réutiliser les adresses du précédent.
  if (dbPromise) {
    dbPromise.then((db) => db.close()).catch(() => {});
    urlCache.clear();
  }
  openedName = name;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const req = indexedDB.open(name, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(SOURCES)) db.createObjectStore(SOURCES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    dbPromise = null;
    openedName = null;
    throw e;
  });
  return dbPromise;
};

const tx = async (mode, fn, storeName = STORE) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const store = t.objectStore(storeName);
    let result;
    Promise.resolve(fn(store)).then((r) => {
      result = r;
    });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction annulée'));
  });
};

const reqValue = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const dataUrlToBlob = async (dataUrl) => (await fetch(dataUrl)).blob();

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

const makeId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** Vrai si le magasin d'images est utilisable sur cet appareil. */
export const pageImagesAvailable = async () => {
  try {
    await openDb();
    return true;
  } catch {
    return false;
  }
};

/** Vrai s'il reste la place d'ajouter `bytes` en gardant une marge. */
export const hasRoomForPageImages = async (bytes) => {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (!quota) return true;
    return quota - (usage || 0) - bytes > SAFETY_MARGIN;
  } catch {
    return true;
  }
};

/** Enregistre des images `data:` et renvoie leurs références, dans le même ordre. */
export const storePageImages = async (dataUrls) => {
  const blobs = await Promise.all(dataUrls.map(dataUrlToBlob));
  const ids = blobs.map(() => makeId());
  await tx('readwrite', (store) => {
    blobs.forEach((b, i) => store.put(b, ids[i]));
  });
  return ids.map((id) => REF_PREFIX + id);
};


/** Source affichable : URL `blob:` pour une référence, valeur telle quelle sinon. */
export const resolvePageImage = async (src) => {
  if (!isPageImageRef(src)) return src;
  const id = refId(src);
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await tx('readonly', (store) => reqValue(store.get(id)));
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
};

export const usePageImageSrc = (src) => {
  const cached = isPageImageRef(src) ? urlCache.get(refId(src)) : src;
  const [resolved, setResolved] = useState(cached || null);
  const [arrivals, setArrivals] = useState(0);
  // Une image téléchargée depuis le compte relance la lecture des pages qui l'attendaient.
  useEffect(() => {
    if (!isPageImageRef(src) || resolved) return undefined;
    const onReady = (e) => e.detail === refId(src) && setArrivals((n) => n + 1);
    window.addEventListener(PAGE_IMAGE_READY_EVENT, onReady);
    return () => window.removeEventListener(PAGE_IMAGE_READY_EVENT, onReady);
  }, [src, resolved]);
  useEffect(() => {
    let alive = true;
    if (!isPageImageRef(src)) {
      setResolved(src);
      return undefined;
    }
    const hit = urlCache.get(refId(src));
    if (hit) {
      setResolved(hit);
      return undefined;
    }
    resolvePageImage(src)
      .then((url) => alive && setResolved(url))
      .catch(() => alive && setResolved(null));
    return () => {
      alive = false;
    };
  }, [src, arrivals]);
  return resolved;
};

/* ── PDF d'origine ── */

/** Enregistre le PDF d'origine d'un document importé ; renvoie son identifiant. */
export const storePdfSource = async (blob) => {
  const id = makeId();
  await tx('readwrite', (store) => store.put(blob, id), SOURCES);
  return id;
};

/** Le PDF d'origine (Blob), ou null s'il n'est plus là. */
export const getPdfSource = async (id) => {
  try {
    return (await tx('readonly', (store) => reqValue(store.get(id)), SOURCES)) || null;
  } catch {
    return null;
  }
};

/** Identifiants des originaux présents sur la tablette. */
export const listPdfSourceIds = async () => {
  try {
    return (await tx('readonly', (store) => reqValue(store.getAllKeys()), SOURCES)) || [];
  } catch {
    return [];
  }
};

/** Réécrit un original (restauration Google Drive). */
export const putPdfSource = (id, blob) => tx('readwrite', (store) => store.put(blob, id), SOURCES);

/* ── Parcours des données ── */

const forEachPage = (data, fn) => {
  const visitNotebook = (nb) =>
    (nb?.sections || []).forEach((s) => (s.pages || []).forEach((p) => fn(p)));
  (data?.notebooks || []).forEach(visitNotebook);
  (data?.trash?.notebooks || []).forEach((entry) => visitNotebook(entry?.notebook || entry));
  (data?.trash?.pages || []).forEach((entry) => fn(entry?.page || entry));
};

/** Références d'images utilisées par un espace de travail (corbeille comprise). */
export const collectPageImageRefs = (data) => {
  const refs = new Set();
  forEachPage(data, (p) => {
    if (isPageImageRef(p?.pdfBackground)) refs.add(p.pdfBackground);
    (p?.images || []).forEach((im) => {
      if (isPageImageRef(im?.src)) refs.add(im.src);
    });
  });
  return refs;
};

/** Identifiants des PDF d'origine utilisés (corbeille comprise). */
export const collectPdfSourceIds = (data) => {
  const ids = new Set();
  forEachPage(data, (p) => {
    if (p?.pdfSource?.id) ids.add(p.pdfSource.id);
  });
  return ids;
};

const mapPages = (data, fn) => {
  const mapNotebook = (nb) =>
    nb?.sections
      ? { ...nb, sections: nb.sections.map((s) => ({ ...s, pages: (s.pages || []).map(fn) })) }
      : nb;
  const trash = data.trash || {};
  return {
    ...data,
    notebooks: (data.notebooks || []).map(mapNotebook),
    trash: {
      ...trash,
      notebooks: (trash.notebooks || []).map((e) =>
        e?.notebook ? { ...e, notebook: mapNotebook(e.notebook) } : mapNotebook(e)
      ),
      pages: (trash.pages || []).map((e) => (e?.page ? { ...e, page: fn(e.page) } : fn(e))),
    },
  };
};

/**
 * Migration : chaque image `data:` intégrée passe dans le magasin et devient
 * une référence. Renvoie { data, migrated } ; sans IndexedDB, rien ne change.
 */
export const migrateInlinePageImages = async (data) => {
  if (!data) return { data, migrated: 0 };
  const inline = [];
  forEachPage(data, (p) => {
    if (typeof p?.pdfBackground === 'string' && p.pdfBackground.startsWith('data:')) {
      inline.push(p.pdfBackground);
    }
  });
  if (!inline.length || !(await pageImagesAvailable())) return { data, migrated: 0 };
  const unique = [...new Set(inline)];
  const refs = await storePageImages(unique); // lève une erreur si l'écriture échoue
  const byData = new Map(unique.map((d, i) => [d, refs[i]]));
  const next = mapPages(data, (p) =>
    p?.pdfBackground && byData.has(p.pdfBackground) ? { ...p, pdfBackground: byData.get(p.pdfBackground) } : p
  );
  return { data: next, migrated: unique.length };
};

/**
 * Supprime les images et les PDF d'origine que plus rien ne référence.
 * `keep` : références d'images ; `keepSources` : identifiants d'originaux.
 */
export const cleanupPageImages = async (keep, keepSources = null) => {
  if (!(await pageImagesAvailable())) return 0;
  const keepIds = new Set([...keep].map(refId));
  const keys = await tx('readonly', (store) => reqValue(store.getAllKeys()));
  const stale = (keys || []).filter((k) => !keepIds.has(k));
  if (stale.length) await tx('readwrite', (store) => stale.forEach((k) => store.delete(k)));
  let staleSources = [];
  if (keepSources) {
    const srcKeys = await listPdfSourceIds();
    staleSources = srcKeys.filter((k) => !keepSources.has(k));
    if (staleSources.length) {
      await tx('readwrite', (store) => staleSources.forEach((k) => store.delete(k)), SOURCES);
    }
  }
  return stale.length + staleSources.length;
};

/** Images référencées, en `data:`, pour une sauvegarde (Google Drive). */
export const exportPageImages = async (refs) => {
  const out = {};
  for (const ref of refs) {
    const blob = await tx('readonly', (store) => reqValue(store.get(refId(ref))));
    if (blob) out[refId(ref)] = await blobToDataUrl(blob);
  }
  return out;
};

/** Réécrit dans le magasin les images d'une sauvegarde (seulement celles qui manquent). */
export const importPageImages = async (map) => {
  const entries = Object.entries(map || {});
  if (!entries.length || !(await pageImagesAvailable())) return 0;
  const existing = new Set(await tx('readonly', (store) => reqValue(store.getAllKeys())));
  const missing = entries.filter(([id]) => !existing.has(id));
  if (!missing.length) return 0;
  const blobs = await Promise.all(missing.map(([, d]) => dataUrlToBlob(d)));
  await tx('readwrite', (store) => missing.forEach(([id], i) => store.put(blobs[i], id)));
  return missing.length;
};

/* ── Synchronisation avec le compte (édition publique) ── */

const idOfRef = (ref) => (isPageImageRef(ref) ? refId(ref) : ref);

/** Contenu d'une image locale (Blob) ou null. `id` : identifiant, avec ou sans le préfixe `img:`. */
export const getPageImageBlob = async (id) => {
  try {
    return (await tx('readonly', (store) => reqValue(store.get(idOfRef(id))))) || null;
  } catch {
    return null;
  }
};

/** Enregistre une image reçue du compte sous son identifiant d'origine, puis prévient les pages. */
export const putPageImageBlob = async (id, blob) => {
  const key = idOfRef(id);
  await tx('readwrite', (store) => store.put(blob, key));
  window.dispatchEvent(new CustomEvent(PAGE_IMAGE_READY_EVENT, { detail: key }));
};

/** Identifiants des images présentes sur l'appareil. */
export const listPageImageIds = async () => {
  try {
    return (await tx('readonly', (store) => reqValue(store.getAllKeys()))) || [];
  } catch {
    return [];
  }
};

/** Efface la base d'images du compte actif (« effacer cet appareil »). */
export const currentImageDbName = () => dbName();
export const deleteImageDatabase = async (name = dbName()) => {
  try {
    if (dbPromise) (await dbPromise).close();
  } catch {
    /* déjà fermée */
  }
  dbPromise = null;
  openedName = null;
  urlCache.clear();
  if (typeof indexedDB === 'undefined') return;
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
};
