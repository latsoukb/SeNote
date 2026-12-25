/**
 * Dessin de l'écran à points (96 × 31) à partir de l'état de machine.js.
 * renderLcd(état) → { on: Uint8Array, cursor, status, lines } ; lines sert aux lecteurs d'écran et aux tests.
 */
import { numeratorText, toExact } from './exact';
import { readable } from './keys';
import { GLYPHS, SMALL } from './lcdFont';
import { formatNumber, primeFactors, toDms } from './math';
import { gridSpec } from './machine';
import { LISTS, menuPage } from './menus';
import { hasStructure, layout, speak, tokenText } from './natural';
import { parseFormat } from './prefs';
import { CONSTANTS_LIST } from './tables';

export const COLS = 96;
export const ROWS = 31;
const LINE = 8;
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

const superscript = (n) => [...String(n)].map((ch) => SUP[ch]).join('');
const glyph = (ch) => GLYPHS[ch] ?? GLYPHS['?'];
const widthOf = (text) => [...text].reduce((w, ch) => w + glyph(ch).length + 1, 0);
const smallWidth = (text) => [...text].reduce((w, ch) => w + (SMALL[ch] ?? SMALL[' ']).length + 1, 0) - 1;

/** Nombre décimal selon le réglage, avec « ×10 » et exposant. */
const withExponent = (text) => text.replace(/E(-?\d+)$/, (_, e) => (e === '0' ? '' : `⏨${superscript(e)}`)).replace('−', '-');
const decimal = (s, v, view) => {
  if (view === 'dms') return withExponent(toDms(v));
  if (view === 'fact') {
    const text = primeFactors(v).map(([p, k]) => `${p}${k > 1 ? superscript(k) : ''}`).join('×');
    return text;
  }
  if (view && typeof view === 'object') {
    const mantissa = Number((v / 10 ** view.eng).toPrecision(10));
    return withExponent(`${formatNumber(mantissa, { small: 1e-30 })}E${view.eng}`);
  }
  return withExponent(formatNumber(v, parseFormat(s.format)));
};

const exactOf = (v, view) => (view === 'exact' || view === 'mixed' ? toExact(v) : null);
/** Forme exacte sur une seule ligne : « √3⌟2 ». */
const inline = (s, v, view) => {
  const e = exactOf(v, view);
  if (!e) return decimal(s, v, typeof view === 'string' && view !== 'dms' ? 'dec' : view);
  return `${e.sign < 0 ? '-' : ''}${numeratorText(e)}${e.d > 1 ? `⌟${e.d}` : ''}`;
};
const complexText = (s, z, view, polar) => {
  if (polar) {
    const r = Math.hypot(z.re, z.im);
    const turn = { DEG: 180, RAD: Math.PI, GRAD: 200 }[s.unit];
    return [inline(s, r, view), `∠${inline(s, Number(((Math.atan2(z.im, z.re) * turn) / Math.PI).toPrecision(14)), view)}`];
  }
  const im = Math.abs(z.im) === 1 ? '' : inline(s, Math.abs(z.im), view);
  const imag = `${z.im < 0 ? '-' : z.re === 0 ? '' : '+'}${im}i`;
  return z.re === 0 ? [imag] : [inline(s, z.re, view), imag];
};

/** Une fraction ou un texte à dessiner : { text } ou { num, den }. */
const pieces = (s, v, view) => {
  const e = exactOf(v, view);
  if (!e || e.d === 1) return [{ text: inline(s, v, view) }];
  const out = e.sign < 0 ? [{ text: '-' }] : [];
  const mixed = (view === 'mixed') !== (s.fracMode === 'ab/c');
  if (mixed && !e.pi && e.root === 1 && e.n > e.d) {
    return [...out, { text: String(Math.floor(e.n / e.d)) }, { num: String(e.n % e.d), den: String(e.d) }];
  }
  return [...out, { num: numeratorText(e), den: String(e.d) }];
};
const pieceWidth = (p) => (p.text !== undefined ? widthOf(p.text) : Math.max(widthOf(p.num), widthOf(p.den)) + 2);

class Screen {
  constructor() {
    this.on = new Uint8Array(COLS * ROWS);
    this.said = [];
    this.cursor = null;
  }

  dot(x, y, value = 1) {
    if (x >= 0 && x < COLS && y >= 0 && y < ROWS) this.on[y * COLS + x] = value;
  }

  glyphs(font, text, x, y, height, value) {
    let at = x;
    [...text].forEach((ch) => {
      const cols = font[ch] ?? font['?'] ?? font[' '];
      cols.forEach((bits, i) => {
        for (let r = 0; r < height; r += 1) if (bits & (1 << r)) this.dot(at + i, y + r, value);
      });
      at += cols.length + 1;
    });
  }

  say(text, x, y) {
    if (text.trim()) this.said.push({ text: readable(text), x, y });
  }

  text(text, x, y) {
    this.glyphs(GLYPHS, text, x, y, 7, 1);
    this.say(text, x, y);
  }

  right(text, y) {
    this.text(text, COLS + 1 - widthOf(text), y);
  }

  small(text, x, y, value = 1) {
    this.glyphs(SMALL, text.toUpperCase(), x, y, 5, value);
    this.say(text, x, y);
  }

  /** Suite de textes et de fractions, calée à droite sur les 17 lignes du bas. */
  run(list, scroll = 0) {
    const total = list.reduce((w, p) => w + pieceWidth(p), 0);
    const tall = list.some((p) => p.num !== undefined);
    const overflow = Math.max(0, total - 1 - COLS);
    let x = overflow ? -Math.min(overflow, scroll * 12) : COLS + 1 - total;
    list.forEach((p) => {
      const w = pieceWidth(p);
      if (p.text !== undefined) this.glyphs(GLYPHS, p.text, x, tall ? 19 : 24, 7, 1);
      else {
        this.glyphs(GLYPHS, p.num, x + Math.floor((w - widthOf(p.num)) / 2), 14, 7, 1);
        this.glyphs(GLYPHS, p.den, x + Math.floor((w - widthOf(p.den)) / 2), 24, 7, 1);
        for (let i = 0; i < w - 1; i += 1) this.dot(x + i, 22);
      }
      x += w;
    });
    this.say(list.map((p) => p.text ?? `${p.num}/${p.den}`).join(' ').replace(/^- /, '-'), 0, 24);
    return overflow > 0;
  }

  /**
   * Saisie en écriture naturelle, dans les lignes y à y + h − 1. L'écran suit le curseur quand elle dépasse.
   * Retourne true s'il en reste à droite.
   */
  natural(s, { y = 0, h = ROWS, cursor = true, compact = false } = {}) {
    const box = layout(s.buf, compact);
    const here = box.carets.find((c) => c.i === s.cur) ?? box.carets[0];
    const height = box.up + box.down + 1;
    const spill = Math.max(0, height - h);
    const caretTop = box.up + here.y - here.up;
    // En hauteur : on montre le haut, puis on descend juste assez pour voir la case du curseur.
    const lift = cursor ? Math.min(spill, Math.max(0, caretTop + here.up + here.down + 1 - h)) : Math.floor(spill / 2);
    const slide = cursor ? Math.max(0, Math.min(here.x - COLS + 8, box.w - COLS + 2)) : 0;
    const axis = y + box.up - lift;
    box.dots.forEach(([a, b]) => {
      const row = axis + b;
      if (row >= y && row < y + h) this.dot(a - slide + (cursor ? 1 : 0), row);
    });
    this.say(speak(s.buf), 0, y);
    if (cursor) this.cursor = { x: here.x - slide, y: axis + here.y - here.up, w: 1, h: here.up + here.down + 1 };
    return box.w - slide > COLS + 1;
  }

  /** Ligne de saisie coupée en plusieurs lignes ; retourne le nombre de lignes nécessaires. */
  entry(s, { y = 0, rows = 3, cursor = true } = {}) {
    const lines = [[]];
    let x = 0;
    let caret = null;
    s.buf.forEach((token, i) => {
      [...tokenText(token)].forEach((ch, k) => {
        const w = glyph(ch).length + 1;
        if (x + w > COLS + 1) {
          lines.push([]);
          x = 0;
        }
        if (k === 0 && i === s.cur) caret = { x, line: lines.length - 1, w: w - 1 };
        lines[lines.length - 1].push({ ch, x });
        x += w;
      });
    });
    if (!caret) {
      if (x > COLS - 2) {
        lines.push([]);
        x = 0;
      }
      caret = { x, line: lines.length - 1, w: 5 };
    }
    const first = cursor ? Math.max(0, caret.line - rows + 1) : 0;
    lines.slice(first, first + rows).forEach((line, i) => line.forEach(({ ch, x: cx }) => this.glyphs(GLYPHS, ch, cx, y + i * LINE, 7, 1)));
    this.say(s.buf.map(tokenText).join(''), 0, y);
    if (cursor) {
      const cy = y + (caret.line - first) * LINE;
      this.cursor = s.overwrite ? { x: caret.x, y: cy + 6, w: Math.max(3, caret.w), h: 1 } : { x: Math.max(0, caret.x - 1), y: cy, w: 1, h: 7 };
    }
    return lines.length;
  }
}

/** Nombre raccourci pour tenir dans une case de tableau. */
const cellText = (v, width) => {
  if (v === null) return 'ERROR';
  let text = '';
  for (let digits = 7; digits > 0; digits -= 1) {
    text = String(Number(v.toPrecision(digits))).replace('e+', 'E').replace('e', 'E');
    if (smallWidth(text) <= width) return text;
  }
  return text;
};

const drawGrid = (d, s, { cols, rows, numbered, title, get, r, c }, bottom) => {
  const left = numbered || title === undefined ? 9 : 1;
  const shown = Math.min(3, cols.length);
  const c0 = Math.max(0, Math.min(c - shown + 1, cols.length - shown));
  const r0 = Math.max(0, Math.min(r - 1, rows - 3));
  const w = Math.floor((COLS - left) / shown);
  if (title) d.small(title, 1, 0);
  for (let j = 0; j < shown; j += 1) {
    const x = left + j * w;
    const head = cols[c0 + j];
    if (head) d.small(head, x + Math.floor((w - smallWidth(head)) / 2), 0);
    if (!title || j > 0) for (let y = 6; y < 23; y += 1) d.dot(x - 1, y);
    for (let i = 0; i < 3 && r0 + i < rows; i += 1) {
      const y = 6 + i * 6;
      const here = r0 + i === r && c0 + j === c;
      if (here) for (let yy = y - 1; yy < y + 5; yy += 1) for (let xx = x; xx < x + w - 1; xx += 1) d.dot(xx, yy);
      const v = get(r0 + i, c0 + j);
      const text = v === null && numbered ? '' : cellText(v, w - 4);
      d.small(text, x + w - 2 - smallWidth(text), y, here ? 0 : 1);
    }
  }
  if (left === 9) for (let i = 0; i < 3 && r0 + i < rows; i += 1) d.small(String(r0 + i + 1), 7 - smallWidth(String(r0 + i + 1)), 6 + i * 6);
  bottom();
  return { up: r > 0, down: r < rows - 1 };
};

/** Lignes occupées par le résultat, en bas de l'écran. */
const resultHeight = ({ res, ...s }) => {
  if (res.k === 'real' && ['exact', 'mixed'].includes(res.view) && pieces(s, res.v, res.view).some((p) => p.num !== undefined)) return 17;
  return res.k === 'pair' || res.k === 'cplx' ? 15 : 7;
};

const drawResult = (d, s) => {
  const { res } = s;
  switch (res.k) {
    case 'real':
      if (typeof res.view === 'string' && ['exact', 'mixed'].includes(res.view)) d.run(pieces(s, res.v, res.view));
      else d.right(decimal(s, res.v, res.view), 24);
      break;
    case 'pair':
      res.items.forEach(([label, v], i) => {
        d.text(label, 0, 16 + i * LINE);
        d.right(inline(s, v, res.view), 16 + i * LINE);
      });
      break;
    case 'cplx': {
      const parts = complexText(s, res.v, res.view, res.polar);
      if (widthOf(parts.join('')) <= COLS + 1) d.right(parts.join(''), 24);
      else parts.forEach((p, i) => d.right(p, 16 + i * LINE));
      break;
    }
    case 'base': {
      const base = { DEC: 10, HEX: 16, BIN: 2, OCT: 8 }[s.base];
      const text = s.base === 'DEC' ? String(res.v) : (res.v >>> 0).toString(base).toUpperCase();
      const rows = text.match(/.{1,16}(?=(.{16})*$)/g);
      rows.forEach((row, i) => d.right(row, 24 - (rows.length - 1 - i) * LINE));
      break;
    }
    case 'bool':
      d.right(res.v ? 'TRUE' : 'FALSE', 24);
      break;
    default:
  }
};

/** Écriture d'un ensemble de solutions : « X<A,B<X » puis les valeurs. */
const inequalityPieces = (intervals, show) => intervals.flatMap((iv, i) => {
  const out = i ? [{ text: ',' }] : [];
  if (iv.lo !== null && iv.lo === iv.hi) return [...out, { text: 'X=' }, ...show(iv.lo)];
  if (iv.lo !== null) out.push(...show(iv.lo), { text: iv.loInc ? '≤' : '<' });
  out.push({ text: 'X' });
  if (iv.hi !== null) out.push({ text: iv.hiInc ? '≤' : '<' }, ...show(iv.hi));
  return out;
});

const drawSolutions = (d, s) => {
  const { scr } = s;
  if (scr.from === 'ineq') {
    if (scr.intervals.length === 0) d.text('No-Solution', 0, 8);
    else if (scr.intervals[0].lo === null && scr.intervals[0].hi === null) {
      d.text('All Real', 0, 8);
      d.text('Numbers', 0, 16);
    } else {
      const names = new Map();
      const letter = (v) => {
        if (!names.has(v)) names.set(v, 'ABC'[names.size]);
        return [{ text: names.get(v) }];
      };
      d.text(inequalityPieces(scr.intervals, letter).map((p) => p.text).join(''), 0, 0);
      const wide = d.run(inequalityPieces(scr.intervals, (v) => pieces(s, v, scr.view)), scr.scroll);
      return { left: wide && scr.scroll > 0, right: wide };
    }
    return {};
  }
  const { label, v } = scr.items[scr.i];
  d.text(label, 0, 0);
  if (typeof v === 'number') {
    if (['exact', 'mixed'].includes(scr.view)) d.run(pieces(s, v, scr.view));
    else d.right(decimal(s, v, scr.view), 24);
  } else {
    const parts = complexText(s, v, scr.view, false);
    if (widthOf(parts.join('')) <= COLS + 1) d.right(parts.join(''), 24);
    else parts.forEach((p, i) => d.right(p, 16 + i * LINE));
  }
  return { up: scr.i > 0, down: scr.i < scr.items.length - 1 };
};

const drawBottomEntry = (d, s, value) => {
  if (hasStructure(s.buf)) d.natural(s, { y: 8, h: 23 });
  else if (s.buf.length) d.entry(s, { y: 24, rows: 1 });
  else if (value !== null) d.right(decimal(s, value, 'dec'), 24);
};

const draw = (d, s) => {
  const { scr } = s;
  if (scr.t === 'menu') {
    const { items, columns, pages } = menuPage(s, scr.name, scr.page);
    items.forEach(([label], i) => {
      const text = `${i + 1}:${label}`;
      if (columns === 2) d.text(text, (i % 2) * 50, Math.floor(i / 2) * LINE);
      else d.text(text, 0, i * LINE);
    });
    return { up: scr.page > 0, down: scr.page < pages - 1 };
  }
  if (scr.t === 'list') {
    for (let i = 0; i < 4; i += 1) {
      const k = scr.page * 4 + i;
      const typed = scr.typed && String(k + 1).padStart(2, '0').startsWith(scr.typed);
      d.text(`${String(k + 1).padStart(2, '0')}${typed ? '►' : ':'}${LISTS[scr.name].labels[k]}`, 0, i * LINE);
      if (scr.name === 'CONST') {
        const value = String(CONSTANTS_LIST[k].value.toPrecision(4)).replace('e+', 'E').replace('e', 'E');
        d.small(value, COLS - smallWidth(value), i * LINE + 1);
      }
    }
    return { up: scr.page > 0, down: scr.page < 9 };
  }
  if (scr.t === 'num') {
    d.text(scr.kind === 'norm' ? 'Norm 1~2?' : `${scr.kind === 'fix' ? 'Fix' : 'Sci'} 0~9?`, 0, 0);
    return {};
  }
  if (scr.t === 'confirm') {
    d.text(`Reset ${scr.what}?`, 0, 0);
    d.text('[=]  :Yes', 0, 16);
    d.text('[AC] :Cancel', 0, 24);
    return {};
  }
  if (s.err) {
    d.text(s.err, 0, 0);
    d.text('[AC]  :Cancel', 0, 16);
    d.text('[◄][►]:Goto', 0, 24);
    return {};
  }
  if (scr.t === 'grid') {
    const spec = gridSpec(s);
    const here = spec.get(scr.r, scr.c);
    return drawGrid(d, s, { ...spec, r: scr.r, c: scr.c }, () => drawBottomEntry(d, s, here));
  }
  if (scr.t === 'table') {
    const names = ['X', 'F(X)', 'G(X)'].slice(0, scr.rows[0].length);
    const value = scr.rows[scr.r][scr.c];
    return drawGrid(d, s, { cols: names, rows: scr.rows.length, get: (r, c) => scr.rows[r][c], r: scr.r, c: scr.c }, () => (value === null ? d.right('ERROR', 24) : drawBottomEntry(d, s, value)));
  }
  if (scr.t === 'sols') return drawSolutions(d, s);
  if (scr.t === 'ask') {
    d.text(scr.labels[scr.i], 0, 0);
    drawBottomEntry(d, s, typeof scr.values[scr.i] === 'number' ? scr.values[scr.i] : 0);
    return { up: scr.i > 0, down: scr.i < scr.labels.length - 1 };
  }
  if (scr.t === 'fx') {
    d.text(`${scr.which}(X)=`, 0, 0);
    if (hasStructure(s.buf)) d.natural(s, { y: 8, h: 23 });
    else d.entry(s, { y: 8 });
    return {};
  }
  if (s.res?.k === 'mat' || s.res?.k === 'vec') {
    const { rows, r, c } = s.res;
    return drawGrid(d, s, { title: s.res.k === 'mat' ? 'MatAns' : 'VctAns', cols: rows[0].map(() => ''), rows: rows.length, get: (i, j) => rows[i][j], r, c }, () => d.right(decimal(s, rows[r][c], 'dec'), 24));
  }
  if (hasStructure(s.buf)) {
    if (!s.res) d.natural(s);
    else {
      // Le résultat garde ses lignes ; la saisie passe en petits caractères si elle ne tient pas au-dessus.
      const room = ROWS - 1 - resultHeight(s);
      const box = layout(s.buf);
      const more = d.natural(s, { h: room, cursor: false, compact: box.up + box.down + 1 > room });
      drawResult(d, s);
      return { up: s.hist.length > 1, right: more };
    }
    return {};
  }
  const lines = d.entry(s, { rows: s.res ? 1 : 4, cursor: !s.res });
  if (s.res) drawResult(d, s);
  return { up: s.hist.length > (s.res ? 1 : 0), right: Boolean(s.res) && lines > 1 };
};

/** Petits signes fixes de la première rangée de l'écran. */
const statusOf = (s, arrows) => {
  const fmt = parseFormat(s.format).mode;
  return {
    S: s.shift, A: s.alpha, M: s.vars.M !== 0, STO: s.pend === 'STO', RCL: s.pend === 'RCL',
    mode: { STAT: 'STAT', CMPLX: 'CMPLX', MATRIX: 'MAT', VECTOR: 'VCT', VERIF: 'VERIF', BASE: { DEC: 'Dec', HEX: 'Hex', BIN: 'Bin', OCT: 'Oct' }[s.base] }[s.mode] ?? null,
    unit: { DEG: 'D', RAD: 'R', GRAD: 'G' }[s.unit],
    fmt: { fix: 'FIX', sci: 'SCI', eng: 'ENG' }[fmt] ?? null,
    math: s.io === 'math',
    note: s.res?.note ?? (s.res?.more ? 'Disp' : null),
    ...arrows,
  };
};

export const renderLcd = (s) => {
  const d = new Screen();
  const arrows = s.off ? {} : draw(d, s);
  // Lecture de haut en bas, puis de gauche à droite.
  const rows = d.said.sort((a, b) => a.y - b.y || a.x - b.x).reduce((acc, { text, y }) => {
    if (acc.length && acc[acc.length - 1].y === y) acc[acc.length - 1].text += ` ${text}`;
    else acc.push({ text, y });
    return acc;
  }, []);
  return { on: d.on, cursor: d.cursor, status: s.off ? null : statusOf(s, arrows), lines: rows.map((r) => r.text) };
};

/** Tracé SVG des points allumés (repère 96 × 31), un léger vide sépare les points. */
export const dotsPath = (on) => {
  let path = '';
  on.forEach((v, i) => {
    if (v) path += `M${(i % COLS) + 0.04} ${Math.floor(i / COLS) + 0.04}h.92v.92h-.92z`;
  });
  return path;
};
