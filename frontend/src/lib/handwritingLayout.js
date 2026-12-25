/**
 * Mise en page d'une transcription : le texte reprend la place, la ligne, la taille et la couleur
 * de l'écriture, mot par mot. Une zone transcrite porte `words` :
 * `{ t, line, dx, by, w, size, color, fit }` — `dx` et `by` (ligne de base) depuis le coin de la zone,
 * `w` la place disponible jusqu'au mot suivant (le mot est resserré s'il la dépasse : `fit`).
 */
import { getStrokeBounds } from './shapeGeometry';
import { PAGE_W } from './pageDimensions';

export const WORD_FONT = 'Inter, system-ui, -apple-system, sans-serif';
export const MIN_SIZE = 8;
export const MAX_SIZE = 160;

// Hauteurs d'encre d'un mot tapé, en « em » : sert à retrouver le corps d'après l'écriture.
const CAP = 0.73;
const X_HEIGHT = 0.53;
const DESCENT = 0.21;
const TALL = /[A-ZÀ-ÖØ-Þ0-9bdfhkltàâäéèêëîïôöùûü!?'’"()[\]{}/\\|%&$€@#]/;
const LOW = /[gjpqyç,;Q()[\]{}]/;
const LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ0-9]/;

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const clampSize = (size) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, size));

const union = (rects) => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};

let measureCtx;
export const measureWord = (text, size) => {
  if (measureCtx === undefined) {
    measureCtx = typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent) ? null : document.createElement('canvas').getContext('2d');
  }
  if (!measureCtx) return text.length * size * 0.55;
  measureCtx.font = `${size}px ${WORD_FONT}`;
  return measureCtx.measureText(text).width;
};

/** Traits regroupés par ligne d'écriture, de haut en bas. Points, accents et barres rejoignent la plus proche. */
export const segmentLines = (strokes) => {
  const items = strokes.map((s) => ({ s, r: getStrokeBounds(s) })).filter((i) => i.r);
  if (!items.length) return [];
  const tall = median(items.map((i) => i.r.h).filter((h) => h > 4)) || 16;
  const isMain = (i) => i.r.h >= tall * 0.55;
  const lines = [];
  items
    .filter(isMain)
    .sort((a, b) => a.r.y + a.r.h / 2 - (b.r.y + b.r.h / 2))
    .forEach((item) => {
      const { y, h } = item.r;
      const line = lines.find((l) => {
        const overlap = Math.min(l.bottom, y + h) - Math.max(l.top, y);
        return overlap > 0.4 * Math.min(h, l.bottom - l.top);
      });
      if (!line) lines.push({ top: y, bottom: y + h, items: [item] });
      else {
        line.items.push(item);
        line.top = Math.min(line.top, y);
        line.bottom = Math.max(line.bottom, y + h);
      }
    });
  items
    .filter((i) => !isMain(i))
    .forEach((item) => {
      const cy = item.r.y + item.r.h / 2;
      const distance = (l) => Math.max(0, l.top - cy, cy - l.bottom);
      const near = lines.reduce((best, l) => (!best || distance(l) < distance(best) ? l : best), null);
      if (near && distance(near) <= tall) near.items.push(item);
      else lines.push({ top: item.r.y, bottom: item.r.y + item.r.h, items: [item] });
    });
  return lines
    .sort((a, b) => a.top + a.bottom - (b.top + b.bottom))
    .map((l) => ({ items: l.items, box: union(l.items.map((i) => i.r)) }));
};

/**
 * Exactement autant de lignes de texte que de lignes d'écriture : SeNia ne décide jamais des retours
 * à la ligne. Si son découpage diffère, les mots sont répartis selon la largeur de chaque ligne.
 */
export const wordsByLine = (text, widths) => {
  const rows = String(text).split('\n').map((r) => r.split(/\s+/).filter(Boolean)).filter((r) => r.length);
  if (rows.length === widths.length) return rows;
  const words = rows.flat();
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const chars = words.reduce((a, w) => a + w.length + 1, 0);
  const out = widths.map(() => []);
  let line = 0;
  let used = 0;
  let limit = (widths[0] / total) * chars;
  words.forEach((w) => {
    while (line < widths.length - 1 && used + (w.length + 1) / 2 > limit) {
      line += 1;
      limit += (widths[line] / total) * chars;
    }
    out[line].push(w);
    used += w.length + 1;
  });
  return out;
};

/** Sépare une ligne en `count` mots aux plus grands blancs ; null si les blancs manquent (mots liés). */
const splitAtGaps = (items, count) => {
  const sorted = [...items].sort((a, b) => a.r.x - b.r.x);
  const clusters = [];
  sorted.forEach((item) => {
    const last = clusters[clusters.length - 1];
    if (last && item.r.x <= last.right) {
      last.items.push(item);
      last.right = Math.max(last.right, item.r.x + item.r.w);
    } else clusters.push({ left: item.r.x, right: item.r.x + item.r.w, items: [item] });
  });
  if (clusters.length < count) return null;
  const cuts = new Set(
    clusters
      .slice(1)
      .map((c, i) => ({ at: i + 1, gap: c.left - clusters[i].right }))
      .sort((a, b) => b.gap - a.gap)
      .slice(0, count - 1)
      .map((g) => g.at)
  );
  const groups = [[]];
  clusters.forEach((c, i) => {
    if (cuts.has(i)) groups.push([]);
    groups[groups.length - 1].push(...c.items);
  });
  return groups;
};

/** Couleur qui couvre le plus de points, dans l'intervalle horizontal donné. */
const dominantColor = (items, left = -Infinity, right = Infinity) => {
  const count = new Map();
  items.forEach(({ s }) => {
    const n = (s.points || []).filter((p) => p.x >= left && p.x <= right).length;
    if (n) count.set(s.color, (count.get(s.color) || 0) + n);
  });
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || items[0]?.s.color;
};

/** Emplacement de chaque mot d'une ligne : son encre, ou à défaut une part de la ligne. */
const slots = (line, words) => {
  const groups = splitAtGaps(line.items, words.length);
  if (groups) return groups.map((g) => ({ rect: union(g.map((i) => i.r)), color: dominantColor(g) }));
  const chars = words.reduce((a, w) => a + w.length, words.length - 1);
  let at = 0;
  return words.map((word) => {
    const left = line.box.x + (at / chars) * line.box.w;
    const w = (word.length / chars) * line.box.w;
    at += word.length + 1;
    return { rect: { ...line.box, x: left, w }, color: dominantColor(line.items, left, left + w) };
  });
};

/**
 * Tailles voisines réunies (écart de moins de 45 %) : chaque groupe prend sa valeur du milieu,
 * deux tailles vraiment différentes restent deux tailles.
 */
const groupSizes = (sizes) => {
  const groups = [];
  [...sizes].sort((a, b) => a - b).forEach((v) => {
    const last = groups[groups.length - 1];
    if (last && v <= last[0] * 1.45) last.push(v);
    else groups.push([v]);
  });
  return (v) => median(groups.find((g) => g.includes(v)));
};

const layoutLine = (line, words, index) => {
  const found = slots(line, words).map((slot, i) => {
    const t = words[i];
    const descent = LOW.test(t) ? DESCENT : 0;
    const em = (TALL.test(t) ? CAP : X_HEIGHT) + descent;
    const size = LETTER.test(t) ? slot.rect.h / em : null;
    return { t, ...slot, size, baseline: size ? slot.rect.y + slot.rect.h - descent * size : null };
  });
  const lettered = found.filter((f) => f.size);
  const size = median(lettered.map((f) => f.size)) || line.box.h / CAP;
  const baseline = median(lettered.map((f) => f.baseline)) || line.box.y + line.box.h;
  // L'écriture varie un peu d'un mot à l'autre : seuls les vrais écarts de taille sont gardés.
  const sizeOf = groupSizes(lettered.map((f) => f.size));
  return found.map((f, i) => {
    const own = f.size ? sizeOf(f.size) : size;
    const by = f.baseline && Math.abs(f.baseline - baseline) > own * 0.3 ? f.baseline : baseline;
    const fontSize = clampSize(own);
    // Le mot garde sa taille ; il n'est resserré que s'il devait toucher le suivant ou sortir de la page.
    const next = found[i + 1]?.rect.x;
    const w = Math.max(f.rect.w, next ? next - f.rect.x - fontSize * 0.2 : PAGE_W - 8 - f.rect.x);
    return { t: f.t, line: index, x: f.rect.x, y: by, w, size: fontSize, color: f.color, fit: measureWord(f.t, fontSize) > w };
  });
};

const textOf = (words) => {
  const lines = [];
  words.forEach((w) => {
    (lines[w.line] ||= []).push(w.t);
  });
  return lines.filter(Boolean).map((l) => l.join(' ')).join('\n');
};

/** Zone complète (sans identifiant) posée sur l'écriture, ou null s'il n'y a rien à placer. */
export const layoutTranscription = (text, strokes) => {
  const lines = segmentLines(strokes);
  if (!lines.length) return null;
  const rows = wordsByLine(text, lines.map((l) => l.box.w));
  const placed = lines.flatMap((line, i) => (rows[i]?.length ? layoutLine(line, rows[i], i) : []));
  if (!placed.length) return null;
  const x = Math.max(0, Math.min(...placed.map((w) => w.x)));
  const y = Math.max(0, Math.min(...placed.map((w) => w.y - w.size * 0.8)));
  const words = placed.map(({ x: wx, y: wy, ...w }) => ({ ...w, dx: wx - x, by: wy - y }));
  return {
    x,
    y,
    text: textOf(words),
    color: dominantColor(lines.flatMap((l) => l.items)),
    size: median(words.map((w) => w.size)),
    width: Math.max(...words.map((w) => w.dx + (w.fit ? w.w : measureWord(w.t, w.size)))),
    height: Math.max(...words.map((w) => w.by + w.size * 0.25)),
    words,
  };
};

/** Zone agrandie ou réduite d'un facteur, coin haut-gauche fixe. */
export const scaleWordBox = (box, factor) => {
  const sizes = box.words.map((w) => w.size);
  const f = Math.min(MAX_SIZE / Math.max(...sizes), Math.max(MIN_SIZE / Math.min(...sizes), factor));
  return {
    size: box.size * f,
    width: box.width * f,
    height: box.height * f,
    words: box.words.map((w) => ({ ...w, dx: w.dx * f, by: w.by * f, w: w.w * f, size: w.size * f })),
  };
};

/** Correction au clavier : mêmes mots par ligne, la mise en page reste ; sinon texte simple, sans retour ajouté. */
export const editWordBox = (box, text) => {
  const rows = text.split('\n').map((r) => r.split(/\s+/).filter(Boolean));
  const ids = [...new Set(box.words.map((w) => w.line))];
  const same = rows.length === ids.length && rows.every((r, i) => r.length === box.words.filter((w) => w.line === ids[i]).length);
  if (!same) return { text, words: undefined, height: undefined, nowrap: true };
  const flat = rows.flat();
  const words = box.words.map((w, i) => ({ ...w, t: flat[i], fit: measureWord(flat[i], w.size) > w.w }));
  return { text, words };
};
