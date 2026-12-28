import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { PAGE_W, PAGE_H, TEMPLATE_IMAGE_FILES } from './pageDimensions';
import { getAllNotebookPages } from './notebookSections';
import { normalizeTemplateId } from './pageTemplates';
import { LINE_WIDTH, MARGIN_WIDTH, vectorPaper } from './paper';
import { getPdfSource, isPageImageRef, resolvePageImage } from './pageImages';
import { isNativeApp } from './platform';
import { PDF_H, PDF_SCALE, PDF_W, parseCssColor, writePage } from './pdfPageWriter';

/**
 * Export PDF vectoriel (spec .scratch/export-pdf, section 1) : une page de
 * cahier → une page A4. Fond (original importé, image, modèle), traits en
 * chemins et zones de texte en vrai texte. Aucun canvas : la mémoire reste
 * bornée aux ressources partagées (police, modèles, originaux en cache).
 */

const base = process.env.PUBLIC_URL || '';
const assetUrl = (rel) => `${base}/${rel}`.replace(/\/+/g, '/');

const fetchBytes = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Chargement impossible : ${url}`);
  return new Uint8Array(await res.arrayBuffer());
};

const base64ToBytes = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/** Octets d'une image de fond (magasin IndexedDB, `data:` ou URL distante). */
const loadImageBytes = async (src) => {
  if (isPageImageRef(src)) {
    const url = await resolvePageImage(src);
    return url ? fetchBytes(url) : null;
  }
  if (isNativeApp() && /^https?:/i.test(src)) {
    try {
      const { CapacitorHttp } = await import('@capacitor/core');
      const res = await CapacitorHttp.get({ url: src, responseType: 'arraybuffer' });
      if (res.status >= 200 && res.status < 300 && res.data) {
        return typeof res.data === 'string' ? base64ToBytes(res.data) : new Uint8Array(res.data);
      }
    } catch {
      /* repli sur fetch */
    }
  }
  return fetchBytes(src);
};

const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

/** Format que pdf-lib n'intègre pas (WebP, GIF…) : conversion en PNG. */
const toPngBytes = async (bytes) => {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  canvas.width = 0;
  canvas.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
};

/** Papiers vectoriels et anciens modèles en CSS (lignes, points) : petite page générée une fois. */
const buildCssTemplatePdf = async (id) => {
  const doc = await PDFDocument.create();
  const p = doc.addPage([PDF_W, PDF_H]);
  const paper = vectorPaper(id);
  if (paper) {
    const line = (x1, y1, x2, y2, color, width) =>
      p.drawLine({
        start: { x: x1 * PDF_SCALE, y: PDF_H - y1 * PDF_SCALE },
        end: { x: x2 * PDF_SCALE, y: PDF_H - y2 * PDF_SCALE },
        thickness: width * PDF_SCALE,
        color: parseCssColor(color).color,
      });
    p.drawRectangle({ x: 0, y: 0, width: PDF_W, height: PDF_H, color: parseCssColor(paper.paper).color });
    paper.xs.forEach((x) => line(x, 0, x, paper.bottom, paper.line, LINE_WIDTH));
    paper.ys.forEach((y) => line(0, y, PAGE_W, y, paper.line, LINE_WIDTH));
    if (paper.marginX) line(paper.marginX, 0, paper.marginX, paper.bottom, paper.margin, MARGIN_WIDTH);
    return doc.save();
  }
  const grey = rgb(148 / 255, 163 / 255, 184 / 255);
  if (id === 'lined') {
    for (let y = 32; y < PAGE_H; y += 32) {
      p.drawRectangle({ x: 0, y: PDF_H - (y + 1) * PDF_SCALE, width: PDF_W, height: PDF_SCALE, color: grey, opacity: 0.35 });
    }
  } else if (id === 'dotted') {
    for (let y = 22; y < PAGE_H; y += 22) {
      for (let x = 22; x < PAGE_W; x += 22) {
        p.drawCircle({ x: x * PDF_SCALE, y: PDF_H - y * PDF_SCALE, size: 1.2 * PDF_SCALE, color: grey, opacity: 0.5 });
      }
    }
  } else {
    return null;
  }
  return doc.save();
};

/** Ressources partagées d'un export, chargées une fois et réutilisées. */
const createResources = (doc) => {
  const templates = new Map();
  const sources = new Map();
  const images = new Map();
  let font = null;

  const once = (map, key, load) => {
    if (!map.has(key)) map.set(key, load().catch(() => null));
    return map.get(key);
  };

  return {
    font: () => {
      if (!font) {
        font = fetchBytes(assetUrl('fonts/Inter-Regular.ttf')).then((bytes) =>
          doc.embedFont(bytes, { subset: true })
        );
      }
      return font;
    },

    /** Modèle de page vectoriel (PDF source de public/templates), ou null. */
    template: (templateId) => {
      const id = normalizeTemplateId(templateId || 'seyes');
      return once(templates, id, async () => {
        const file = TEMPLATE_IMAGE_FILES[id];
        const bytes = file
          ? await fetchBytes(assetUrl(`templates/${file === 'seyes' ? 'seyes' : `${file}-source`}.pdf`))
          : await buildCssTemplatePdf(id);
        if (!bytes) return null;
        const [page] = await doc.embedPdf(bytes, [0]);
        return page;
      });
    },

    /** Page `n` (à partir de 1) du PDF d'origine conservé, ou null. */
    sourcePage: async ({ id, page }) => {
      const src = await once(sources, id, async () => {
        const blob = await getPdfSource(id);
        if (!blob) return null;
        const pdf = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
        return pdf.isEncrypted ? null : pdf;
      });
      if (!src || !(page >= 1 && page <= src.getPageCount())) return null;
      const p = src.getPage(page - 1);
      // Une page tournée s'affiche autrement que son contenu brut : on garde l'image.
      if (p.getRotation().angle % 360 !== 0) return null;
      const crop = p.getCropBox();
      return doc.embedPage(p, {
        left: crop.x,
        bottom: crop.y,
        right: crop.x + crop.width,
        top: crop.y + crop.height,
      });
    },

    /** Image de fond intégrée telle quelle (JPEG, PNG), ou null. */
    image: (src) =>
      once(images, src, async () => {
        const bytes = await loadImageBytes(src);
        if (!bytes?.length) return null;
        if (isJpeg(bytes)) return doc.embedJpg(bytes);
        if (isPng(bytes)) return doc.embedPng(bytes);
        return doc.embedPng(await toPngBytes(bytes));
      }),
  };
};

/** Fond d'une page : original, sinon image, sinon modèle ; null pour une page blanche. */
const pageBackground = async (page, res) => {
  if (page?.pdfSource?.id) {
    const original = await res.sourcePage(page.pdfSource).catch(() => null);
    if (original) return { page: original };
  }
  if (page?.pdfBackground) {
    const image = await res.image(page.pdfBackground);
    if (image) return { image };
  }
  const template = await res.template(page?.template);
  return template ? { page: template } : null;
};

export const pdfFileName = (notebook) => {
  const base =
    (notebook?.title || 'Cahier')
      .replace(/[/\\?%*:|"<>]/g, '-')
      .trim()
      .slice(0, 80) || 'Cahier';
  return `${base}.pdf`;
};

export const buildNotebookPdf = async (notebook) => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(notebook?.title || 'Cahier');
  doc.setCreator('SeNote');
  doc.setProducer('SeNote');
  const res = createResources(doc);
  const font = await res.font();

  const pages = getAllNotebookPages(notebook);
  if (!pages.length) {
    doc.addPage([PDF_W, PDF_H]).drawText(notebook?.title || 'Cahier', { x: 40, y: PDF_H - 60, size: 12, font });
  }

  // Une page à la fois : seules les ressources partagées restent en mémoire.
  for (const page of pages) {
    const pdfPage = doc.addPage([PDF_W, PDF_H]);
    const background = await pageBackground(page, res);
    const images = await Promise.all(
      (page.images || []).map(async (object) => ({ object, image: await res.image(object.src).catch(() => null) }))
    );
    writePage(pdfPage, page, { background, font, images });
  }

  return doc;
};

export const notebookToPdfBlob = async (notebook) => {
  const doc = await buildNotebookPdf(notebook);
  const bytes = await doc.save();
  if (!bytes || bytes.byteLength < 800) {
    throw new Error('PDF généré vide');
  }
  return new Blob([bytes], { type: 'application/pdf' });
};

export const exportNotebookToPdf = async (notebook) => {
  const blob = await notebookToPdfBlob(notebook);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = pdfFileName(notebook);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
