import { dashPattern, lineWidthOf } from './lineStyle';
import {
  BlendMode,
  LineCapStyle,
  LineJoinStyle,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin, scale, translate } from 'pdf-lib';
import { PAGE_W } from './pageDimensions';
import { highlighterOn, inkOn, isDarkPaper } from './paper';
import { marginBand } from './pageObjects';
import { isVariableStroke, variableStrokePath } from './inkOutline';
import { strokeToSvgPath } from './strokeSvg';

/**
 * Dessin d'une page de cahier dans une page PDF (pdf-lib), en vectoriel.
 * Aucune dépendance au navigateur : le fond et les polices sont fournis
 * déjà intégrés au document par l'appelant (exportNotebookPdf.js).
 */

/** A4 en points ; une unité de page vaut 595 / 900 point. */
export const PDF_W = 595;
export const PDF_H = 842;
export const PDF_SCALE = PDF_W / PAGE_W;

/** Inter : ascendante et descendante (hhea, 2048 unités par em). */
const INTER_ASCENT = 1984 / 2048;
const INTER_DESCENT = 494 / 2048;
/** `leading-snug` des zones de texte à l'écran. */
const TEXT_LINE_HEIGHT = 1.375;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Couleur CSS (#rgb, #rrggbb, #rrggbbaa, rgb(), rgba()) → { color, alpha }. */
export const parseCssColor = (value, fallback = '#0F172A') => {
  const s = String(value || fallback).trim();
  let r;
  let g;
  let b;
  let a = 1;
  let m = s.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
    if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
  } else if ((m = s.match(/^rgba?\(([^)]+)\)$/i))) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    [r, g, b] = parts;
    if (parts.length > 3) a = parts[3];
  }
  if ([r, g, b].some((v) => !Number.isFinite(v))) {
    return value === fallback ? { color: rgb(0, 0, 0), alpha: 1 } : parseCssColor(fallback, fallback);
  }
  return { color: rgb(clamp01(r / 255), clamp01(g / 255), clamp01(b / 255)), alpha: clamp01(a) };
};

/** Chemins SVG en unités de page : origine en haut à gauche, y vers le bas. */
const svgOpts = { x: 0, y: PDF_H, scale: PDF_SCALE };

/**
 * pdf-lib 1.17.1 calcule mal la commande `T` (le point de contrôle est
 * réfléchi deux fois : contour en dents de scie). On la remplace par des `Q`
 * explicites. Gère les commandes absolues M, L, Q, T, Z et passe le reste.
 */
export const expandSmoothQuadratics = (d) => {
  if (!/T/.test(d)) return d;
  const out = [];
  let cx = 0;
  let cy = 0;
  let ctrl = null;
  const re = /([A-Za-z])([^A-Za-z]*)/g;
  let m;
  while ((m = re.exec(d))) {
    const cmd = m[1];
    const nums = (m[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
    if (cmd === 'T') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const qx = ctrl ? 2 * cx - ctrl[0] : cx;
        const qy = ctrl ? 2 * cy - ctrl[1] : cy;
        out.push(`Q${qx},${qy} ${nums[i]},${nums[i + 1]}`);
        ctrl = [qx, qy];
        cx = nums[i];
        cy = nums[i + 1];
      }
      continue;
    }
    out.push(m[0].trim());
    if (cmd === 'Q' && nums.length >= 4) {
      const n = nums.length - (nums.length % 4);
      ctrl = [nums[n - 4], nums[n - 3]];
      cx = nums[n - 2];
      cy = nums[n - 1];
    } else {
      ctrl = null;
      if ((cmd === 'M' || cmd === 'L') && nums.length >= 2) {
        cx = nums[nums.length - 2];
        cy = nums[nums.length - 1];
      }
    }
  }
  return out.join(' ');
};

const drawStroke = (pdfPage, s, dark) => {
  if (isVariableStroke(s)) {
    const d = expandSmoothQuadratics(variableStrokePath(s));
    if (!d) return;
    const { color, alpha } = parseCssColor(inkOn(s.color, dark));
    pdfPage.drawSvgPath(d, { ...svgOpts, color, opacity: alpha });
    return;
  }
  const d = strokeToSvgPath(s);
  if (!d) return;
  const isHi = s.type === 'highlighter';
  const { color, alpha } = parseCssColor(inkOn(s.color, dark));
  pdfPage.drawSvgPath(d, {
    ...svgOpts,
    borderColor: color,
    borderWidth: lineWidthOf(s),
    borderLineCap: isHi ? LineCapStyle.Butt : LineCapStyle.Round,
    borderOpacity: isHi ? highlighterOn(dark).opacity * alpha : alpha,
    borderDashArray: dashPattern(s) || undefined,
    blendMode: isHi && !dark ? BlendMode.Multiply : undefined,
  });
};

/** Traits : surligneur d'abord, encre ensuite (comme à l'écran). */
export const drawStrokes = (pdfPage, strokes = [], dark = false) => {
  // drawSvgPath n'a pas d'option de jointure : jointures rondes pour toute la page.
  pdfPage.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
  strokes.filter((s) => s.type === 'highlighter').forEach((s) => drawStroke(pdfPage, s, dark));
  strokes.filter((s) => s.type !== 'highlighter').forEach((s) => drawStroke(pdfPage, s, dark));
  pdfPage.pushOperators(popGraphicsState());
};

/**
 * Retours à la ligne d'une zone de texte, comme `white-space: pre-wrap` :
 * coupure aux espaces, un mot plus long que la largeur dépasse.
 */
export const wrapTextLines = (text, maxWidth, measure) => {
  const out = [];
  String(text || '')
    .split('\n')
    .forEach((para) => {
      const tokens = para.match(/\S+\s*|\s+/g) || [''];
      let line = '';
      tokens.forEach((tok) => {
        const candidate = line + tok.trimEnd();
        if (line && line.trim() && measure(candidate) > maxWidth) {
          out.push(line.trimEnd());
          line = tok;
        } else {
          line += tok;
        }
      });
      out.push(line.trimEnd());
    });
  return out;
};

/** Largeur d'affichage d'une zone de texte (même calcul que TextBox.jsx). */
export const textBoxWidth = (t) => {
  const size = t.size || 16;
  const width = t.width || Math.max(80, (t.text?.length || 0) * (size * 0.55) + 8);
  return Math.min(width, PAGE_W - t.x - 8);
};

/** Zones de texte : vrai texte PDF en Inter, sélectionnable. */
export const drawTextBoxes = (pdfPage, textBoxes = [], font, dark = false) => {
  textBoxes.forEach((t) => {
    if (!t?.text || !String(t.text).trim()) return;
    if (t.words) {
      // Zone transcrite : chaque mot à sa place, resserré à la largeur de l'écriture.
      t.words.forEach((w) => {
        const { color, alpha } = parseCssColor(inkOn(w.color, dark));
        const natural = font.widthOfTextAtSize(w.t, w.size);
        pdfPage.pushOperators(
          pushGraphicsState(),
          translate((t.x + w.dx) * PDF_SCALE, PDF_H - (t.y + w.by) * PDF_SCALE),
          scale(natural > w.w ? w.w / natural : 1, 1)
        );
        pdfPage.drawText(w.t, { x: 0, y: 0, size: w.size * PDF_SCALE, font, color, opacity: alpha });
        pdfPage.pushOperators(popGraphicsState());
      });
      return;
    }
    const size = t.size || 16;
    const lineH = size * TEXT_LINE_HEIGHT;
    const lines = t.nowrap ? String(t.text).split('\n') : wrapTextLines(t.text, textBoxWidth(t), (s) => font.widthOfTextAtSize(s, size));
    // Ligne CSS : la zone ascendante + descendante est centrée dans la hauteur de ligne.
    const firstBaseline = t.y + (lineH - (INTER_ASCENT + INTER_DESCENT) * size) / 2 + INTER_ASCENT * size;
    const { color, alpha } = parseCssColor(inkOn(t.color, dark));
    lines.forEach((line, i) => {
      if (!line) return;
      pdfPage.drawText(line, {
        x: t.x * PDF_SCALE,
        y: PDF_H - (firstBaseline + i * lineH) * PDF_SCALE,
        size: size * PDF_SCALE,
        font,
        color,
        opacity: alpha,
      });
    });
  });
};

const objectRect = (o) => ({ x: o.x * PDF_SCALE, y: PDF_H - (o.y + o.h) * PDF_SCALE, width: o.w * PDF_SCALE, height: o.h * PDF_SCALE });

/** Bande de marge : teinte légère et filet, comme à l'écran. */
const drawMargin = (pdfPage, page) => {
  const band = marginBand(page?.margin);
  if (!band) return;
  pdfPage.drawRectangle({ ...objectRect({ x: band.x, y: 0, w: band.w, h: band.h }), color: rgb(0.31, 0.27, 0.9), opacity: 0.06 });
  const lineX = (page.margin === 'left' ? band.x + band.w : band.x) * PDF_SCALE;
  pdfPage.drawLine({ start: { x: lineX, y: 0 }, end: { x: lineX, y: PDF_H }, thickness: 1, color: rgb(0.31, 0.27, 0.9), opacity: 0.28 });
};

/** Caches de révision : tels qu'à l'écran (un cache levé n'est qu'un contour, un cache posé couvre). */
const drawMasks = (pdfPage, masks) => {
  masks.forEach((m) => {
    const { color } = parseCssColor(m.color || '#4f46e5');
    if (m.hidden !== false) pdfPage.drawRectangle({ ...objectRect(m), color, opacity: 1 });
    else pdfPage.drawRectangle({ ...objectRect(m), borderColor: color, borderWidth: 1, borderDashArray: [4, 3], borderOpacity: 0.75 });
  });
};

/**
 * Fige une page terminée : ses opérateurs (gardés en objets par pdf-lib
 * jusqu'à l'enregistrement) deviennent un flux compressé, nombres arrondis
 * au millième. La mémoire reste bornée à une page, et le fichier plus léger.
 * S'appuie sur des champs internes de pdf-lib 1.17.1 (version figée).
 */
export const freezePage = (pdfPage) => {
  const ref = pdfPage.contentStreamRef;
  const stream = pdfPage.contentStream;
  if (!ref || typeof stream?.getUnencodedContents !== 'function') return;
  const raw = stream.getUnencodedContents();
  let text = '';
  for (let i = 0; i < raw.length; i += 8192) text += String.fromCharCode.apply(null, raw.subarray(i, i + 8192));
  text = text.replace(/-?\d+\.\d{4,}/g, (n) => String(Number(Number(n).toFixed(3))));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const { context } = pdfPage.doc;
  context.assign(ref, context.flateStream(bytes));
  pdfPage.contentStream = undefined;
  pdfPage.contentStreamRef = undefined;
};

/**
 * Remplit une page PDF. `background` : `{ page }` (page PDF intégrée),
 * `{ image }` (image intégrée) ou null ; il est étiré sur toute la page,
 * comme à l'écran.
 */
export const writePage = (pdfPage, page, { background, font, images = [] }) => {
  const box = { x: 0, y: 0, width: PDF_W, height: PDF_H };
  if (background?.page) pdfPage.drawPage(background.page, box);
  else if (background?.image) pdfPage.drawImage(background.image, box);
  drawMargin(pdfPage, page);
  images.forEach(({ object, image }) => {
    if (image) pdfPage.drawImage(image, objectRect(object));
  });
  const dark = isDarkPaper(page);
  drawStrokes(pdfPage, page?.strokes || [], dark);
  drawTextBoxes(pdfPage, page?.textBoxes || [], font, dark);
  drawMasks(pdfPage, page?.masks || []);
  freezePage(pdfPage);
};
