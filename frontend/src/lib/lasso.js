import { getStrokeBounds, moveStroke } from './shapeGeometry';
import { makeId } from './id';
import { PAGE_H, PAGE_W } from './pageDimensions';

/**
 * Lasso : ce qu'un contour attrape (traits, textes, images) et ce qu'on peut en faire.
 * Coordonnées de page. Une sélection = { strokes: [ids], texts: [ids], images: [ids] }.
 * Les fonctions qui modifient la page renvoient un patch (`strokes`, `textBoxes`, `images`)
 * où les éléments non choisis restent les mêmes objets.
 */
const SAMPLE_STEP = 6;
export const COPY_OFFSET = 24;

export const pointInPolygon = (p, polygon) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/** Points régulièrement espacés : une longue ligne de deux points compte sur toute sa longueur. */
const samples = (points) => {
  const out = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev) {
      const n = Math.floor(Math.hypot(p.x - prev.x, p.y - prev.y) / SAMPLE_STEP);
      for (let k = 1; k < n; k += 1) out.push({ x: prev.x + ((p.x - prev.x) * k) / n, y: prev.y + ((p.y - prev.y) * k) / n });
    }
    out.push(p);
  });
  return out;
};

export const textBounds = (t) => {
  if (t.words) return { x: t.x, y: t.y, w: t.width, h: t.height };
  const size = t.size || 16;
  const lines = (t.text || '').split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  // Largeur de ce qui est écrit, pas de la zone (200 par défaut même pour un mot).
  const w = Math.min(t.width || Infinity, Math.max(24, longest * size * 0.55 + 8));
  return { x: t.x, y: t.y, w, h: Math.max(1, lines.length) * size * 1.4 };
};

const centerInside = (r, polygon) => pointInPolygon({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, polygon);

export const emptySelection = () => ({ strokes: [], texts: [], images: [] });
export const selectionCount = (sel) => (sel ? sel.strokes.length + sel.texts.length + sel.images.length : 0);

/** Ce que le contour (fermé d'office) entoure : un trait compte dès que la moitié de sa longueur est dedans. */
export const lassoSelect = (page, polygon) => {
  if (!polygon || polygon.length < 3) return emptySelection();
  const strokeInside = (s) => {
    const pts = samples(s.points || []);
    if (!pts.length) return false;
    return pts.filter((p) => pointInPolygon(p, polygon)).length * 2 >= pts.length;
  };
  return {
    strokes: (page.strokes || []).filter(strokeInside).map((s) => s.id),
    texts: (page.textBoxes || []).filter((t) => centerInside(textBounds(t), polygon)).map((t) => t.id),
    images: (page.images || []).filter((i) => centerInside(i, polygon)).map((i) => i.id),
  };
};

const picked = (page, sel) => {
  const s = new Set(sel.strokes);
  const t = new Set(sel.texts);
  const i = new Set(sel.images);
  return {
    s,
    t,
    i,
    strokes: (page.strokes || []).filter((e) => s.has(e.id)),
    texts: (page.textBoxes || []).filter((e) => t.has(e.id)),
    images: (page.images || []).filter((e) => i.has(e.id)),
  };
};

/** Rectangle englobant de ce qui est choisi et encore sur la page, ou null. */
export const selectionBounds = (page, sel) => {
  if (!selectionCount(sel)) return null;
  const p = picked(page, sel);
  const rects = [...p.strokes.map(getStrokeBounds), ...p.texts.map(textBounds), ...p.images].filter(Boolean);
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};

/** Déplacement retenu : la sélection ne sort pas de la page (et ce qui dépassait déjà peut revenir). */
export const clampMove = (bounds, dx, dy) => ({
  dx: Math.min(Math.max(dx, Math.min(0, -bounds.x)), Math.max(0, PAGE_W - bounds.x - bounds.w)),
  dy: Math.min(Math.max(dy, Math.min(0, -bounds.y)), Math.max(0, PAGE_H - bounds.y - bounds.h)),
});

const shifted = (o, dx, dy) => ({ ...o, x: o.x + dx, y: o.y + dy });

export const moveSelection = (page, sel, dx, dy) => {
  const p = picked(page, sel);
  const patch = {};
  if (p.strokes.length) patch.strokes = page.strokes.map((e) => (p.s.has(e.id) ? moveStroke(e, dx, dy) : e));
  if (p.texts.length) patch.textBoxes = page.textBoxes.map((e) => (p.t.has(e.id) ? shifted(e, dx, dy) : e));
  if (p.images.length) patch.images = page.images.map((e) => (p.i.has(e.id) ? shifted(e, dx, dy) : e));
  return patch;
};

export const deleteSelection = (page, sel) => {
  const p = picked(page, sel);
  const patch = {};
  if (p.strokes.length) patch.strokes = page.strokes.filter((e) => !p.s.has(e.id));
  if (p.texts.length) patch.textBoxes = page.textBoxes.filter((e) => !p.t.has(e.id));
  if (p.images.length) patch.images = page.images.filter((e) => !p.i.has(e.id));
  return patch;
};

/** Zone transcrite : la couleur choisie vaut pour tous ses mots. */
export const recolorText = (t, color) => ({ ...t, color, ...(t.words ? { words: t.words.map((w) => ({ ...w, color })) } : {}) });

/** Traits et textes seulement : une image garde ses couleurs. */
export const recolorSelection = (page, sel, color) => {
  const p = picked(page, sel);
  const patch = {};
  if (p.strokes.length) patch.strokes = page.strokes.map((e) => (p.s.has(e.id) ? { ...e, color } : e));
  if (p.texts.length) patch.textBoxes = page.textBoxes.map((e) => (p.t.has(e.id) ? recolorText(e, color) : e));
  return patch;
};

/** Copie posée juste à côté, au-dessus ; renvoie aussi la sélection des copies. */
export const copySelection = (page, sel) => {
  const bounds = selectionBounds(page, sel);
  if (!bounds) return { patch: {}, selection: sel };
  // Contre le bord droit ou bas, la copie part dans l'autre sens pour rester visible.
  const dx = bounds.x + bounds.w + COPY_OFFSET <= PAGE_W ? COPY_OFFSET : -COPY_OFFSET;
  const dy = bounds.y + bounds.h + COPY_OFFSET <= PAGE_H ? COPY_OFFSET : -COPY_OFFSET;
  const p = picked(page, sel);
  // Arcs de compas verrouillés : la copie n'appartient pas au même verrou.
  const strokes = p.strokes.map((e) => {
    const c = moveStroke(e, dx, dy);
    if (c.shape?.lockId) c.shape = { ...c.shape, lockId: undefined };
    return { ...c, id: makeId('s') };
  });
  const texts = p.texts.map((e) => ({ ...shifted(e, dx, dy), id: makeId('t') }));
  const images = p.images.map((e) => ({ ...shifted(e, dx, dy), id: makeId('im') }));
  const patch = {};
  if (strokes.length) patch.strokes = [...page.strokes, ...strokes];
  if (texts.length) patch.textBoxes = [...page.textBoxes, ...texts];
  if (images.length) patch.images = [...page.images, ...images];
  return {
    patch,
    selection: { strokes: strokes.map((e) => e.id), texts: texts.map((e) => e.id), images: images.map((e) => e.id) },
  };
};

/** Traits d'écriture de la sélection (surligneurs et formes nettes ne se transcrivent pas). */
export const writingStrokes = (page, sel) => picked(page, sel).strokes.filter((s) => s.type !== 'highlighter' && !s.shape);
