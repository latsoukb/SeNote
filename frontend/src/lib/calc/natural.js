/**
 * Écriture naturelle : fractions empilées, racines à barre, intégrales à bornes, exposants…
 *
 * La saisie reste une liste plate de tokens. Une structure s'y écrit « {frac … | … } » : une ouverture,
 * ses cases séparées par « | », une fermeture. Chaque position du curseur est donc un simple indice,
 * et ◀ ▶ traversent les cases l'une après l'autre.
 */
import { TOKEN_TEXT } from './keys';
import { GLYPHS, SMALL, SMALL_LETTERS } from './lcdFont';
import { syntaxError } from './math';
import { CONSTANTS_LIST, CONVERSIONS_LIST } from './tables';

/** Nombre de cases, et écriture en ligne pour le moteur de calcul. */
const SHAPES = {
  '{frac': { slots: 2, line: ([a, b]) => `((${a})/(${b}))` },
  '{mixed': { slots: 3, line: ([a, b, c]) => `((${a})⌟(${b})⌟(${c}))` },
  '{sqrt': { slots: 1, line: ([a]) => `(√(${a}))` },
  '{cbrt': { slots: 1, line: ([a]) => `(∛(${a}))` },
  '{root': { slots: 2, line: ([n, a]) => `((${n})⎷(${a}))` },
  '{pow': { slots: 1, line: ([n]) => `⇑(${n})` },
  '{exp': { slots: 1, line: ([n]) => `exp(${n})` },
  '{ten': { slots: 1, line: ([n]) => `Ten(${n})` },
  '{logb': { slots: 2, line: ([b, a]) => `log(${b},${a})` },
  '{abs': { slots: 1, line: ([a]) => `abs(${a})` },
  '{integ': { slots: 3, line: ([f, a, b]) => `Integ(${f},${a},${b})` },
  '{deriv': { slots: 2, line: ([f, a]) => `Deriv(${f},${a})` },
  '{sum': { slots: 3, line: ([f, a, b]) => `Sigma(${f},${a},${b})` },
  '{prod': { slots: 3, line: ([f, a, b]) => `Prodt(${f},${a},${b})` },
};
/** Touche → structure posée en affichage naturel. */
export const TEMPLATE_OF = {
  '⌟': '{frac', 'mixed': '{mixed', '√(': '{sqrt', '∛(': '{cbrt', '⎷(': '{root', '^': '{pow', 'exp(': '{exp', 'Ten(': '{ten',
  'logb(': '{logb', 'abs(': '{abs', 'Integ(': '{integ', 'Deriv(': '{deriv', 'Sigma(': '{sum', 'Prodt(': '{prod',
};
/** Les mêmes touches en affichage sur une ligne (LineIO). */
export const LINE_OF = { mixed: '⌟', 'logb(': 'log(' };

export const isOpen = (t) => t in SHAPES;
const isMark = (t) => isOpen(t) || t === '|' || t === '}';
export const hasStructure = (tokens) => tokens.some(isOpen);

/** Structures ouvertes autour de la position at, de l'extérieur vers l'intérieur : { open, close, slots }. */
export const enclosing = (tokens, at) => {
  const stack = [];
  const around = [];
  tokens.forEach((t, i) => {
    if (isOpen(t)) stack.push({ open: i, bars: [] });
    else if (t === '|') stack[stack.length - 1].bars.push(i);
    else if (t === '}') {
      const { open, bars } = stack.pop();
      if (open < at && at <= i) around.push({ open, close: i, bars });
    }
  });
  return around.sort((a, b) => a.open - b.open);
};

// ---------------------------------------------------------------- arbre et écriture en ligne

/** Suite d'éléments { i, token } ou { i, end, shape, slots: [suite] }. from : premier indice de la suite. */
const parseRow = (tokens, from) => {
  const items = [];
  let i = from;
  while (i < tokens.length && tokens[i] !== '|' && tokens[i] !== '}') {
    if (isOpen(tokens[i])) {
      const node = { i, shape: tokens[i], slots: [] };
      let at = i;
      do {
        const row = parseRow(tokens, at + 1);
        node.slots.push(row);
        at = row.end;
      } while (tokens[at] === '|');
      node.end = at + 1;
      items.push(node);
      i = node.end;
    } else {
      items.push({ i, end: i + 1, token: tokens[i] });
      i += 1;
    }
  }
  return { from, end: i, items };
};

const rowSource = (row) => {
  let depth = 0;
  const text = row.items.map((it) => {
    if (it.shape) {
      if (it.slots.some((slot) => slot.items.length === 0)) throw syntaxError();
      return SHAPES[it.shape].line(it.slots.map(rowSource));
    }
    if (it.token.endsWith('(')) depth += 1;
    else if (it.token === ')') depth -= 1;
    return it.token;
  }).join('');
  // Les parenthèses ouvertes se ferment seules, case par case, comme sur l'appareil.
  return text + ')'.repeat(Math.max(0, depth));
};
export const toSource = (tokens) => rowSource(parseRow(tokens, 0));

export const tokenText = (token) => {
  if (token in TOKEN_TEXT) return TOKEN_TEXT[token];
  if (token.startsWith('Cst')) return CONSTANTS_LIST[Number(token.slice(3)) - 1].symbol;
  if (token.startsWith('Cnv')) return CONVERSIONS_LIST[Number(token.slice(3)) - 1];
  return token;
};

const SPOKEN = {
  '{frac': ([a, b]) => `${a}⌟${b}`, '{mixed': ([a, b, c]) => `${a}⌟${b}⌟${c}`, '{sqrt': ([a]) => `√(${a})`, '{cbrt': ([a]) => `³√(${a})`,
  '{root': ([n, a]) => `${n}ˣ√(${a})`, '{pow': ([n]) => `^(${n})`, '{exp': ([n]) => `e^(${n})`, '{ten': ([n]) => `10^(${n})`, '{logb': ([b, a]) => `log(${b},${a})`,
  '{abs': ([a]) => `|${a}|`, '{integ': ([f, a, b]) => `∫(${f},${a},${b})`, '{deriv': ([f, a]) => `d/dx(${f},${a})`, '{sum': ([f, a, b]) => `Σ(${f},${a},${b})`, '{prod': ([f, a, b]) => `Π(${f},${a},${b})`,
};
const speakRow = (row) => (row.items.length === 0 && row.from > 0 ? '□' : row.items.map((it) => (it.shape ? SPOKEN[it.shape](it.slots.map(speakRow)) : tokenText(it.token))).join(''));
/** Lecture sur une ligne ; une case vide se dit « □ ». */
export const speak = (tokens) => speakRow(parseRow(tokens, 0));

// ---------------------------------------------------------------- édition

const POSTFIX = new Set(['²', '³', '⁻¹', '!', '%', '°']);
const ATOM = /^([0-9.[\]]|[A-FXYM]|ans|pre|π|e|i|⏨|Cst\d\d|S_[a-z]\w*|S_[ABC]|MatA|MatB|MatC|MatAns|VctA|VctB|VctC|VctAns|Ran#)$/;

/** Ouverture qui répond à la structure fermée en at. */
const openingOf = (tokens, at) => {
  let depth = 0;
  for (let i = at; ; i -= 1) {
    if (tokens[i] === '}') depth += 1;
    else if (isOpen(tokens[i]) && (depth -= 1) === 0) return i;
  }
};
/** Parenthèse qui répond à celle fermée en at, dans la même case. −1 si elle n'y est pas. */
const parenOf = (tokens, at) => {
  let depth = 0;
  for (let i = at; i >= 0; i -= 1) {
    const t = tokens[i];
    if (t === '}') i = openingOf(tokens, i);
    else if (t === '|' || isOpen(t)) return -1;
    else if (t === ')') depth += 1;
    else if (t.endsWith('(') && (depth -= 1) === 0) return i;
  }
  return -1;
};

/** Début du terme placé juste avant at : la touche fraction en fait son numérateur (« 12 ▯/▯ » → 12 sur □). */
const termStart = (tokens, at) => {
  let i = at;
  for (;;) {
    const t = tokens[i - 1];
    if (t === undefined) return i;
    if (t === '}') i = openingOf(tokens, i - 1);
    else if (t === ')') {
      const open = parenOf(tokens, i - 1);
      if (open < 0) return i;
      i = open;
    } else if (ATOM.test(t) || POSTFIX.has(t)) i -= 1;
    // Signe d'un exposant de dix : 2×10⁻³ reste entier.
    else if (t === '−' && tokens[i - 2] === '⏨') i -= 1;
    else return i;
  }
};

/** Pose une structure au curseur. Retourne { buf, cur } : le curseur va dans la première case vide. */
export const insertShape = (tokens, cur, shape) => {
  const { slots } = SHAPES[shape];
  const start = shape === '{frac' ? termStart(tokens, cur) : cur;
  const taken = tokens.slice(start, cur);
  const piece = [shape, ...taken, ...Array(slots - 1).fill('|'), '}'];
  return { buf: [...tokens.slice(0, start), ...piece, ...tokens.slice(cur)], cur: start + 1 + taken.length + (taken.length ? 1 : 0) };
};

/** DEL : efface avant le curseur, sans jamais casser une structure. */
export const deleteAt = (tokens, cur) => {
  const at = cur === 0 ? 0 : cur - 1;
  const t = tokens[at];
  if (t === undefined) return { buf: tokens, cur };
  if (!isMark(t)) return { buf: tokens.filter((_, i) => i !== at), cur: at };
  // Derrière une structure ou au début d'une case : on passe dans la case précédente.
  if (t !== '|' && t !== '}') {
    const { open, close, bars } = enclosing(tokens, at + 1).find((s) => s.open === at);
    // Début de la première case : la structure s'en va, ce qu'elle contenait reste.
    return { buf: tokens.filter((_, i) => i !== open && i !== close && !bars.includes(i)), cur: at };
  }
  return { buf: tokens, cur: at };
};

// ---------------------------------------------------------------- mise en page

/*
 * Une boîte : { w, up, down, dots: [[x, y]], carets: [{ i, x, y, up, down }] }.
 * y = 0 est l'axe (la barre des fractions) ; up et down comptent les lignes au-dessus et au-dessous.
 */
const H = [3, 2];
const empty = () => ({ w: 0, up: 0, down: 0, dots: [], carets: [] });
const place = (into, box, x, y = 0) => {
  box.dots.forEach(([a, b]) => into.dots.push([a + x, b + y]));
  box.carets.forEach((c) => into.carets.push({ ...c, x: c.x + x, y: c.y + y }));
  into.up = Math.max(into.up, box.up - y);
  into.down = Math.max(into.down, box.down + y);
  into.w = Math.max(into.w, x + box.w);
  return into;
};
const hline = (box, x, y, w) => { for (let i = 0; i < w; i += 1) box.dots.push([x + i, y]); };
const vline = (box, x, y0, y1) => { for (let y = y0; y <= y1; y += 1) box.dots.push([x, y]); };

/** Texte ; small = petits caractères 3 × 5 (exposants et bornes). Un espace d'un point suit chaque lettre. */
const text = (string, small) => {
  const box = { ...empty(), up: H[small], down: H[small] };
  [...string].forEach((ch) => {
    const cols = small ? SMALL_LETTERS[ch] ?? SMALL[ch] ?? SMALL[ch.toUpperCase()] ?? GLYPHS[ch] ?? SMALL['?'] : GLYPHS[ch] ?? GLYPHS['?'];
    cols.forEach((bits, i) => { for (let r = 0; r < 7; r += 1) if (bits & (1 << r)) box.dots.push([box.w + i, r - H[small]]); });
    box.w += cols.length + 1;
  });
  return box;
};

/** Case vide : un cadre creux de cinq points de large ; en petits caractères, un « 0 » n'en a que trois. */
const hollow = (small) => {
  const h = H[small];
  const box = { ...empty(), up: h, down: h, w: 6 };
  const right = 4;
  hline(box, 0, -h, right + 1);
  hline(box, 0, h, right + 1);
  vline(box, 0, -h + 1, h - 1);
  vline(box, right, -h + 1, h - 1);
  return box;
};

const caret = (i, x, small) => ({ i, x, y: 0, up: H[small], down: H[small] });

const layoutRow = (row, small, nested = false) => {
  if (row.items.length === 0) {
    if (!nested) return { ...empty(), up: 3, down: 3, carets: [caret(row.from, 0, small)] };
    return { ...hollow(small), carets: [{ ...caret(row.from, 0, small), slot: true }] };
  }
  const out = { ...empty(), up: H[small], down: H[small] };
  let above = null;
  row.items.forEach((it) => {
    out.carets.push(caret(it.i, out.w, small));
    let box;
    if (it.shape === '{pow') {
      const n = layoutRow(it.slots[0], 1, true);
      if (above === null) {
        // Puissance sans base : la case de la base reste visible devant.
        const base = hollow(small);
        place(out, base, out.w);
        above = base.up;
      }
      box = place(empty(), n, 0, 1 - above - n.down);
    } else box = it.shape ? layoutShape(it, small) : text(tokenText(it.token), small);
    place(out, box, out.w);
    above = box.up;
  });
  out.carets.push(caret(row.end, out.w, small));
  return out;
};

const stacked = (top, bottom) => {
  const w = Math.max(top.w, bottom.w) + 1;
  const out = { ...empty(), w: w + 1 };
  hline(out, 0, 0, w);
  place(out, top, Math.floor((w + 1 - top.w) / 2), -2 - top.down);
  place(out, bottom, Math.floor((w + 1 - bottom.w) / 2), 2 + bottom.up);
  return out;
};

const radical = (index, inside) => {
  const lead = index ? Math.max(0, index.w - 2) : 0;
  const out = empty();
  const x = lead + 3;
  const top = -inside.up - 2;
  vline(out, x, top, inside.down);
  hline(out, x, top, inside.w + 2);
  out.dots.push([x - 1, inside.down - 1], [x - 2, inside.down - 2], [x - 3, inside.down - 1]);
  out.up = inside.up + 2;
  place(out, inside, x + 2);
  if (index) place(out, index, 0, inside.down - 4 - index.down);
  out.w = x + inside.w + 3;
  return out;
};

const parens = (inside, small) => {
  const up = Math.max(inside.up, H[small]);
  const down = Math.max(inside.down, H[small]);
  const out = { ...empty(), up, down };
  vline(out, 0, -up + 1, down - 1);
  out.dots.push([1, -up], [1, down]);
  place(out, inside, 3);
  vline(out, inside.w + 4, -up + 1, down - 1);
  out.dots.push([inside.w + 3, -up], [inside.w + 3, down]);
  out.w = inside.w + 6;
  return out;
};

const layoutShape = (it, small) => {
  // Une fraction dans une fraction passe en petits caractères : l'écran n'a que 31 lignes.
  const inner = it.slots.map((slot) => slot.items.some((x) => x.shape && x.shape !== '{pow'));
  const box = (k, size = small) => layoutRow(it.slots[k], size, true);
  const deep = (k) => box(k, small || inner[k] ? 1 : 0);
  switch (it.shape) {
    case '{frac': return stacked(deep(0), deep(1));
    case '{mixed': {
      const out = place(empty(), box(0), 0);
      return place(out, stacked(deep(1), deep(2)), out.w);
    }
    case '{sqrt': return radical(null, box(0));
    case '{cbrt': return radical(text('3', 1), box(0));
    case '{root': return radical(box(0, 1), box(1));
    case '{exp':
    case '{ten': {
      const base = text(it.shape === '{exp' ? 'e' : '10', small);
      const n = box(0, 1);
      return place(place(empty(), base, 0), n, base.w, 1 - base.up - n.down);
    }
    case '{abs': {
      const inside = box(0);
      const out = place({ ...empty(), up: inside.up, down: inside.down }, inside, 2);
      vline(out, 0, -inside.up, inside.down);
      vline(out, inside.w + 2, -inside.up, inside.down);
      out.w = inside.w + 4;
      return out;
    }
    case '{logb': {
      const out = place(empty(), text('log', small), 0);
      const base = box(0, 1);
      place(out, base, out.w, H[small] + base.up - 1);
      return place(out, parens(box(1), small), out.w);
    }
    case '{integ': {
      const [f, lo, hi] = [box(0), box(1, 1), box(2, 1)];
      const half = Math.max(f.up, f.down, 6);
      const out = empty();
      vline(out, 2, -half + 1, half - 1);
      out.dots.push([3, -half], [4, -half + 1], [1, half], [0, half - 1]);
      out.up = half;
      out.down = half;
      place(out, hi, 6, -half + hi.up);
      place(out, lo, 5, half - lo.down);
      place(out, f, 7 + Math.max(lo.w, hi.w));
      return place(out, text('dx', small), out.w);
    }
    case '{deriv': {
      const out = stacked(text('d', 1), text('dx', 1));
      place(out, parens(box(0), small), out.w);
      const bar = Math.max(out.up, out.down);
      vline(out, out.w, -bar, bar);
      const at = place(place(empty(), text('x=', 1), 0), box(1, 1), 8);
      return place(out, at, out.w + 2, Math.max(0, bar - at.down));
    }
    default: {
      // Σ et Π : borne haute au-dessus, « x= » et borne basse au-dessous.
      const sign = text(it.shape === '{sum' ? 'Σ' : 'Π', 0);
      const low = place(place(empty(), text('x=', 1), 0), box(1, 1), 8);
      const high = box(2, 1);
      const w = Math.max(sign.w, low.w, high.w);
      const out = empty();
      place(out, sign, Math.floor((w - sign.w) / 2));
      place(out, high, Math.floor((w - high.w) / 2), -4 - high.down);
      place(out, low, 0, 5 + low.up);
      return place(out, parens(box(0), small), w);
    }
  }
};

/** compact : petits caractères, pour laisser la place au résultat. */
export const layout = (tokens, compact = false) => layoutRow(parseRow(tokens, 0), compact ? 1 : 0);

/** ▲ ▼ : case située au-dessus ou au-dessous, dans la même structure. null s'il n'y en a pas. */
export const verticalMove = (tokens, cur, dir) => {
  const [outer] = enclosing(tokens, cur);
  if (!outer) return null;
  // D'une borne à l'autre (∫, Σ, Π), du numérateur au dénominateur d'un nombre mixte : directement.
  const inner = enclosing(tokens, cur).pop();
  if (tokens[inner.open] === '{mixed') {
    const [whole, top] = inner.bars;
    if (dir > 0 && cur > whole && cur <= top) return inner.close;
    if (dir < 0 && cur > top) return top;
  }
  if (['{integ', '{sum', '{prod'].includes(tokens[inner.open])) {
    const [low, high] = inner.bars;
    if (dir < 0 && cur > low && cur <= high) return inner.close;
    if (dir > 0 && cur > high) return high;
  }
  const { carets } = layout(tokens);
  const here = carets.find((c) => c.i === cur);
  let best = null;
  carets.forEach((c) => {
    if (c.i <= outer.open || c.i > outer.close) return;
    const dy = (c.y - here.y) * dir;
    if (dy < 3) return;
    const cost = dy * 2 + Math.abs(c.x - here.x);
    if (!best || cost < best.cost) best = { i: c.i, cost };
  });
  return best ? best.i : null;
};
