import * as pdfjsLib from 'pdfjs-dist/webpack.mjs';
import { PAGE_W, PAGE_H } from './pageDimensions';
import { wouldExceedWorkspaceLimit } from './dataStore';
import { hasRoomForPageImages, pageImagesAvailable, storePageImages, storePdfSource } from './pageImages';

const MAX_PAGES = 80;
const JPEG_QUALITY = 0.82;

/** Vrai si l'import de ces pages rentre dans le plafond de stockage local. */
export const checkPdfImportFits = (backgrounds) => {
  const added = (backgrounds || []).reduce((n, bg) => n + (bg?.length || 0), 0);
  return !wouldExceedWorkspaceLimit(added);
};

/**
 * Fonds de pages prêts à entrer dans un cahier : enregistrés dans le magasin
 * d'images (ADR 0002) et remplacés par leurs références. Sans IndexedDB, on
 * garde les images intégrées sous le plafond de 2 Mo. Renvoie null s'il n'y a
 * pas la place.
 */
export const prepareImportedBackgrounds = async (backgrounds, sourceBlob = null) => {
  const list = backgrounds || [];
  if (await pageImagesAvailable()) {
    const bytes = list.reduce((n, bg) => n + (bg?.length || 0), 0);
    if (!(await hasRoomForPageImages(bytes))) return null;
    const refs = await storePageImages(list);
    if (!sourceBlob) return refs;
    // PDF d'origine (export net) : seulement s'il reste la place, sinon l'import se fait sans lui.
    if (!(await hasRoomForPageImages(sourceBlob.size || 0))) {
      refs.sourceDropped = true;
      return refs;
    }
    try {
      const id = await storePdfSource(sourceBlob);
      return refs.map((src, i) => ({ src, pdfSource: { id, page: i + 1 } }));
    } catch {
      refs.sourceDropped = true;
      return refs;
    }
  }
  return checkPdfImportFits(list) ? list : null;
};

/** Message quand l'original n'a pas pu être gardé (place insuffisante). */
export const SOURCE_DROPPED_MESSAGE = 'Ce document sera exporté en image (moins net) : la tablette manque de place.';

const renderPdfPageToDataUrl = async (pdfPage) => {
  const baseVp = pdfPage.getViewport({ scale: 1 });
  const scale = Math.min(PAGE_W / baseVp.width, PAGE_H / baseVp.height);
  const viewport = pdfPage.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  const x = (PAGE_W - viewport.width) / 2;
  const y = (PAGE_H - viewport.height) / 2;
  ctx.save();
  ctx.translate(x, y);
  await pdfPage.render({ canvasContext: ctx, viewport }).promise;
  ctx.restore();

  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
};

/**
 * Lit un fichier PDF et renvoie les images de fond (une par page).
 * @returns {{ title: string, backgrounds: string[] }}
 */
export const parsePdfFile = async (file) => {
  if (!file || file.type !== 'application/pdf') {
    throw new Error('Fichier PDF attendu');
  }

  const buffer = await file.arrayBuffer();
  return parsePdfBuffer(buffer, (file.name || 'Document').replace(/\.pdf$/i, '').trim() || 'Document PDF');
};

const parsePdfBuffer = async (buffer, defaultTitle = 'Document PDF', onPage) => {
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pageCount = pdf.numPages;

  if (pageCount > MAX_PAGES) {
    throw new Error(`PDF trop long (${pageCount} pages, max ${MAX_PAGES})`);
  }

  const backgrounds = [];
  for (let i = 1; i <= pageCount; i++) {
    const page = await pdf.getPage(i);
    backgrounds.push(await renderPdfPageToDataUrl(page));
    onPage?.(i, pageCount);
  }

  return { title: defaultTitle, backgrounds };
};

/** Pages d'un PDF déjà téléchargé (Bibliothèque) ; `onPage(i, n)` suit la conversion. */
export const parsePdfArrayBuffer = (buffer, title, onPage) => parsePdfBuffer(buffer, title, onPage);

/** Importe un PDF depuis une data URL (envoi prof JokkoNote). */
export const parsePdfDataUrl = async (dataUrl, title = 'Document PDF') => {
  const res = await fetch(dataUrl);
  const buffer = await res.arrayBuffer();
  return parsePdfBuffer(buffer, title);
};
