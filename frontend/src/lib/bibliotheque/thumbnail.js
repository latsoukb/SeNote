import { useEffect, useState } from 'react';
import { documentUrl } from './catalogue';

/**
 * Vignette de la première page d'un document de la Bibliothèque. Fabriquée quand la carte
 * approche de l'écran (deux à la fois), puis gardée sur l'appareil : visible hors ligne.
 */
const WIDTH = 320;
const keyOf = (doc) => `${doc.id}:${doc.taille || 0}:${doc.ajouteLe || ''}`;

const render = async (doc) => {
  const pdfjs = await import('pdfjs-dist/webpack.mjs');
  // Lecture par morceaux : un gros livre n'est pas téléchargé en entier pour sa couverture.
  const task = pdfjs.getDocument({ url: documentUrl(doc), disableAutoFetch: true, disableStream: true });
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    task.destroy?.();
  }
};

const queue = [];
let running = 0;
const next = () => {
  if (running >= 2 || !queue.length) return;
  const job = queue.shift();
  running += 1;
  job().finally(() => {
    running -= 1;
    next();
  });
};

// IndexedDB et non localStorage : les vignettes ne doivent jamais prendre la place des cahiers.
const STORE = 'vignettes';
let dbPromise = null;
const withStore = async (mode, action) => {
  try {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('senote-vignettes', 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    const db = await dbPromise;
    return await new Promise((resolve, reject) => {
      const req = action(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    dbPromise = null; // sans IndexedDB ou place pleine : la vignette sera refaite
    return undefined;
  }
};

const pending = new Map();
const enqueue = (job) =>
  new Promise((resolve, reject) => {
    queue.push(() => job().then(resolve, reject));
    next();
  });

export const loadThumbnail = (doc) => {
  const key = keyOf(doc);
  if (!pending.has(key)) {
    pending.set(
      key,
      withStore('readonly', (s) => s.get(key))
        .then(
          (cached) =>
            cached ||
            enqueue(() => render(doc)).then(async (url) => {
              await withStore('readwrite', (s) => s.put(url, key));
              return url;
            })
        )
        .finally(() => pending.delete(key))
    );
  }
  return pending.get(key);
};

/** `ref` : l'élément à surveiller. Renvoie l'image (ou null tant qu'elle n'est pas prête). */
export const useThumbnail = (doc, ref) => {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (url || !ref.current) return undefined;
    let alive = true;
    const start = () => loadThumbnail(doc).then((u) => alive && setUrl(u), () => {});
    if (typeof IntersectionObserver === 'undefined') {
      start();
      return () => {
        alive = false;
      };
    }
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        start();
      },
      { rootMargin: '200px' }
    );
    seen.observe(ref.current);
    return () => {
      alive = false;
      seen.disconnect();
    };
  }, [doc, ref, url]);
  return url;
};
