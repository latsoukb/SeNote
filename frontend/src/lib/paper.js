import { PAGE_H, PAGE_W, cmToPx } from './pageDimensions';

/**
 * Papiers de SeNote, dessinés en vectoriel. Une seule description sert à l'écran, aux aperçus et au PDF :
 * ce qu'on voit est ce qu'on exporte. Un modèle = un type, puis une couleur quand elle a un sens
 * (`grid`, `grid-yellow`, `grid-black`). L'identifiant sans couleur est le blanc : les anciens cahiers ne changent pas.
 */
export const PAPER_TYPES = [
  { id: 'seyes', name: 'Seyès' },
  { id: 'lined-narrow', name: 'Interligne étroit', colors: true },
  { id: 'lined-wide', name: 'Interligne large', colors: true },
  { id: 'grid', name: 'Quadrillé', colors: true },
  { id: 'grid-margin', name: 'Quadrillé + marge', colors: true },
  { id: 'blank', name: 'Vierge', colors: true },
  { id: 'millimeter', name: 'Millimétré' },
  { id: 'music', name: 'Musique' },
];

export const PAPER_COLORS = [
  { id: 'white', name: 'Blanc', swatch: '#FFFFFF' },
  { id: 'yellow', name: 'Jaune', swatch: '#FBF5DC' },
  { id: 'black', name: 'Noir', swatch: '#2B2D31' },
];

const PALETTE = {
  white: { paper: '#FFFFFF', line: '#DADDE1', margin: '#E88B8B' },
  yellow: { paper: '#FBF5DC', line: '#DFD9BC', margin: '#DE8F7C' },
  black: { paper: '#2B2D31', line: '#4A4D54', margin: '#A05C5C' },
};

const typeOf = (id) => PAPER_TYPES.find((t) => t.id === id);

/** `grid-black` → { type: 'grid', color: 'black' }. Un modèle inconnu garde son nom, en blanc. */
export const parsePaper = (templateId) => {
  const id = String(templateId || '');
  const m = /^(.+)-(yellow|black)$/.exec(id);
  return m && typeOf(m[1])?.colors ? { type: m[1], color: m[2] } : { type: id, color: 'white' };
};

export const paperId = (type, color = 'white') => (color === 'white' || !typeOf(type)?.colors ? type : `${type}-${color}`);

export const paperName = (templateId) => {
  const { type, color } = parsePaper(templateId);
  const name = typeOf(type)?.name;
  if (!name) return 'Page';
  return color === 'white' ? name : `${name}, ${PAPER_COLORS.find((c) => c.id === color).name.toLowerCase()}`;
};

/** Pages d'un document importé : leur fond est le document, jamais un papier. */
export const isDarkPaper = (page) => !page?.pdfBackground && parsePaper(page?.template).color === 'black';

export const paperColor = (page) => (page?.pdfBackground ? '#FFFFFF' : PALETTE[parsePaper(page?.template).color].paper);

const steps = (from, step, end) => {
  const out = [];
  for (let i = 0; from + i * step <= end + 0.01; i += 1) out.push(from + i * step);
  return out;
};

/**
 * Carreaux de 5 mm, exactement aux mêmes places que l'ancien quadrillé : l'écriture déjà posée
 * reste alignée quand le papier s'éclaircit ou change de couleur.
 */
const CELL = cmToPx(0.5);
const GRID = { x: 0, y: 8.64, bottom: PAGE_H };
const GRID_MARGIN = { x: 17.01, y: 0.2, bottom: 1243, margin: 145.78 };
const LINED = { 'lined-narrow': 0.6, 'lined-wide': 0.8 };
const LINED_TOP = cmToPx(2);

/** Papier vectoriel : { paper, line, margin, xs, ys, bottom, marginX }, ou null (Seyès, millimétré, musique, PDF). */
export const vectorPaper = (templateId) => {
  const { type, color } = parsePaper(templateId);
  const base = { ...PALETTE[color], xs: [], ys: [], bottom: PAGE_H, marginX: null };
  if (type === 'blank') return base;
  if (LINED[type]) return { ...base, ys: steps(LINED_TOP, cmToPx(LINED[type]), PAGE_H - cmToPx(0.8)) };
  if (type === 'grid') return { ...base, xs: steps(GRID.x, CELL, PAGE_W), ys: steps(GRID.y, CELL, PAGE_H) };
  if (type === 'grid-margin') {
    return {
      ...base,
      xs: steps(GRID_MARGIN.x, CELL, PAGE_W).filter((x) => Math.abs(x - GRID_MARGIN.margin) > 2),
      ys: steps(GRID_MARGIN.y, CELL, GRID_MARGIN.bottom),
      bottom: GRID_MARGIN.bottom,
      marginX: GRID_MARGIN.margin,
    };
  }
  return null;
};

export const LINE_WIDTH = 1;
export const MARGIN_WIDTH = 2;

const urls = new Map();
const n = (v) => Number(v.toFixed(2));

/** Le papier en image SVG (`data:`), nette à tous les zooms, ou null. */
export const paperUrl = (templateId) => {
  if (urls.has(templateId)) return urls.get(templateId);
  const p = vectorPaper(templateId);
  let url = null;
  if (p) {
    const d = [...p.xs.map((x) => `M${n(x)} 0V${n(p.bottom)}`), ...p.ys.map((y) => `M0 ${n(y)}H${PAGE_W}`)].join('');
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}" viewBox="0 0 ${PAGE_W} ${PAGE_H}" preserveAspectRatio="none">` +
      `<rect width="100%" height="100%" fill="${p.paper}"/>` +
      (d ? `<path d="${d}" fill="none" stroke="${p.line}" stroke-width="${LINE_WIDTH}"/>` : '') +
      (p.marginX ? `<path d="M${p.marginX} 0V${p.bottom}" stroke="${p.margin}" stroke-width="${MARGIN_WIDTH}"/>` : '') +
      '</svg>';
    url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
  urls.set(templateId, url);
  return url;
};

/** Dessine le papier sur un canvas. Faux si ce modèle n'est pas vectoriel. */
export const drawPaper = (ctx, templateId, w, h) => {
  const p = vectorPaper(templateId);
  if (!p) return false;
  const sx = w / PAGE_W;
  const sy = h / PAGE_H;
  ctx.save();
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, w, h);
  const lines = (color, width, xs, ys) => {
    if (!xs.length && !ys.length) return;
    // Petit aperçu : un trait d'au moins trois quarts de pixel, sinon le papier paraît vierge.
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.75, width * sx);
    ctx.beginPath();
    xs.forEach((x) => {
      ctx.moveTo(x * sx, 0);
      ctx.lineTo(x * sx, p.bottom * sy);
    });
    ys.forEach((y) => {
      ctx.moveTo(0, y * sy);
      ctx.lineTo(w, y * sy);
    });
    ctx.stroke();
  };
  lines(p.line, LINE_WIDTH, p.xs, p.ys);
  if (p.marginX) lines(p.margin, MARGIN_WIDTH, [p.marginX], []);
  ctx.restore();
  return true;
};

/* ── Encre sur papier noir ── */

const rgbOf = (hex) => {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex || '');
  return m ? { rgb: [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)), alpha: m[2] || '' } : null;
};
const lum = (rgb) => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const DARK_LUM = lum(rgbOf(PALETTE.black.paper).rgb);
const readable = (rgb) => (lum(rgb) + 0.05) / (DARK_LUM + 0.05);
const inks = new Map();

/**
 * Couleur montrée sur papier noir : une encre trop sombre s'éclaircit assez pour se lire (l'encre noire
 * devient presque blanche). Rien n'est enregistré : revenu sur papier clair, le trait reprend sa couleur.
 */
export const inkOn = (color, dark) => {
  if (!dark) return color;
  const key = color || '#0F172A';
  if (inks.has(key)) return inks.get(key);
  const parsed = rgbOf(key);
  let shown = key;
  if (parsed && readable(parsed.rgb) < 4) {
    const mix = (t) => parsed.rgb.map((c) => Math.round(c + (255 - c) * t));
    let t = lum(parsed.rgb) < 0.03 ? 0.93 : 0;
    while (t < 0.95 && readable(mix(t)) < 4.5) t += 0.05;
    shown = `#${mix(t).map((c) => c.toString(16).padStart(2, '0')).join('')}${parsed.alpha}`.toUpperCase();
  }
  inks.set(key, shown);
  return shown;
};

/** Surligneur : « multiplier » disparaît sur le noir, il devient un voile de couleur. */
export const highlighterOn = (dark) => (dark ? { blend: 'normal', opacity: 0.38 } : { blend: 'multiply', opacity: 0.5 });
