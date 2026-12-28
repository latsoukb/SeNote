import { shapeVertices } from './shapeGeometry';
import { dashPattern, lineWidthOf } from './lineStyle';
import { PAGE_W, PAGE_H, TEMPLATE_IMAGE_FILES, getTemplateImageUrl } from './pageDimensions';
import { isVariableStroke, variableStrokePath } from './inkOutline';
import { isPageImageRef, resolvePageImage } from './pageImages';
import { getPageBackground, drawTemplateOnCanvas, normalizeTemplateId } from './pageTemplates';
import { drawPaper, highlighterOn, inkOn, isDarkPaper } from './paper';
import { isNativeApp } from './platform';

const imageCache = new Map();

const loadImageFromUrl = (url) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

const bytesToImage = async (bytes, mime = 'image/png') => {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await loadImageFromUrl(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

const loadBgImageNative = async (src) => {
  try {
    const { CapacitorHttp } = await import('@capacitor/core');
    const res = await CapacitorHttp.get({ url: src, responseType: 'arraybuffer' });
    if (res.status < 200 || res.status >= 300 || !res.data) return null;
    return bytesToImage(res.data);
  } catch {
    return null;
  }
};

const loadBgImage = async (src) => {
  if (!src) return null;
  if (imageCache.has(src)) return imageCache.get(src);

  const p = (async () => {
    // Image de page stockée hors des cahiers (ADR 0002).
    if (isPageImageRef(src)) {
      const url = await resolvePageImage(src).catch(() => null);
      return url ? loadImageFromUrl(url) : null;
    }
    if (isNativeApp()) {
      const nativeImg = await loadBgImageNative(src);
      if (nativeImg) return nativeImg;
    }
    return loadImageFromUrl(src);
  })();

  imageCache.set(src, p);
  // Un échec n'est pas gardé : l'image peut arriver plus tard (connexion, autre appareil).
  p.then((img) => img || imageCache.delete(src));
  return p;
};

const seyesLoad = loadBgImage(getTemplateImageUrl('seyes'));

export const preloadTemplateImages = async () => {
  const ids = Object.keys(TEMPLATE_IMAGE_FILES);
  await Promise.all(
    ids.map((id) => {
      const src = getTemplateImageUrl(id);
      return src ? loadBgImage(src) : Promise.resolve(null);
    })
  );
};

const drawStroke = (ctx, s, sx, sy, dark) => {
  if (isVariableStroke(s)) {
    ctx.save();
    ctx.scale(sx, sy);
    ctx.fillStyle = inkOn(s.color, dark);
    ctx.fill(new Path2D(variableStrokePath(s)));
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.strokeStyle = inkOn(s.color, dark);
  ctx.lineWidth = lineWidthOf(s) * sx;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.type === 'highlighter') {
    const { blend, opacity } = highlighterOn(dark);
    ctx.globalCompositeOperation = blend === 'normal' ? 'source-over' : blend;
    ctx.globalAlpha = opacity;
    ctx.lineCap = 'butt';
  }
  const dash = dashPattern(s);
  if (dash) ctx.setLineDash(dash.map((n) => n * sx));
  ctx.beginPath();
  if (s.shape) {
    const sh = s.shape;
    if (sh.type === 'line') {
      ctx.moveTo(sh.x1 * sx, sh.y1 * sy);
      ctx.lineTo(sh.x2 * sx, sh.y2 * sy);
    } else if (sh.type === 'circle') {
      const rx = (sh.rx ?? sh.r) * sx;
      const ry = (sh.ry ?? sh.r) * sy;
      ctx.ellipse(sh.cx * sx, sh.cy * sy, rx, ry, 0, 0, Math.PI * 2);
    } else if (sh.type === 'rect') {
      ctx.rect(sh.x * sx, sh.y * sy, sh.w * sx, sh.h * sy);
    } else if (sh.type === 'triangle') {
      ctx.moveTo(sh.x1 * sx, sh.y1 * sy);
      ctx.lineTo(sh.x2 * sx, sh.y2 * sy);
      ctx.lineTo(sh.x3 * sx, sh.y3 * sy);
      ctx.closePath();
    } else if (sh.type === 'arc') {
      const full = Math.abs(sh.end - sh.start) >= Math.PI * 2 - 1e-3;
      ctx.moveTo((sh.cx + sh.r * Math.cos(full ? 0 : sh.start)) * sx, (sh.cy + sh.r * Math.sin(full ? 0 : sh.start)) * sy);
      ctx.arc(sh.cx * sx, sh.cy * sy, sh.r * sx, full ? 0 : sh.start, full ? Math.PI * 2 : sh.end, !full && Boolean(sh.ccw));
    } else {
      // Flèche, polygone, cœur : leurs sommets.
      shapeVertices(sh).forEach((p, i) => (i ? ctx.lineTo(p.x * sx, p.y * sy) : ctx.moveTo(p.x * sx, p.y * sy)));
    }
  } else if (s.points?.length) {
    ctx.moveTo(s.points[0].x * sx, s.points[0].y * sy);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x * sx, s.points[i].y * sy);
    }
  }
  ctx.stroke();
  ctx.restore();
};

export const drawPageToCanvas = async (ctx, page, destW, destH, { forExport = false } = {}) => {
  const sx = destW / PAGE_W;
  const sy = destH / PAGE_H;
  const templateId = page?.template || 'seyes';
  // Réduction de l'image du modèle : lissage de qualité, sinon les traits fins
  // (marge rouge, lignes du Seyès) disparaissent dans les petits aperçus.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (forExport) {
    drawTemplateOnCanvas(ctx, templateId, destW, destH);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, destW, destH);
  }

  const bg = getPageBackground(page);
  if (!page?.pdfBackground && drawPaper(ctx, normalizeTemplateId(templateId), destW, destH)) {
    // Papier vectoriel : déjà dessiné, à la bonne taille.
  } else if (bg.type === 'image') {
    const img = await loadBgImage(bg.src);
    if (img) ctx.drawImage(img, 0, 0, destW, destH);
    else if (!forExport) drawTemplateOnCanvas(ctx, templateId, destW, destH);
  } else if (!forExport) {
    drawTemplateOnCanvas(ctx, templateId, destW, destH);
  }

  if (page.margin === 'left' || page.margin === 'right') {
    const w = destW * 0.27;
    const x = page.margin === 'left' ? 0 : destW - w;
    ctx.fillStyle = 'rgba(79,70,229,0.06)';
    ctx.fillRect(x, 0, w, destH);
    ctx.fillStyle = 'rgba(79,70,229,0.28)';
    ctx.fillRect(page.margin === 'left' ? w - 1 : x, 0, 1.5, destH);
  }
  for (const im of page.images || []) {
    const img = await loadBgImage(im.src);
    if (img) ctx.drawImage(img, im.x * sx, im.y * sy, im.w * sx, im.h * sy);
  }

  const strokes = page.strokes || [];
  const dark = isDarkPaper(page);
  strokes.filter((s) => s.type === 'highlighter').forEach((s) => drawStroke(ctx, s, sx, sy, dark));
  strokes.filter((s) => s.type !== 'highlighter').forEach((s) => drawStroke(ctx, s, sx, sy, dark));
  (page.masks || []).forEach((m) => {
    if (m.hidden === false) return;
    ctx.fillStyle = m.color || '#4f46e5';
    ctx.fillRect(m.x * sx, m.y * sy, m.w * sx, m.h * sy);
  });
};

export { seyesLoad };
