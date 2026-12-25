/**
 * La calculatrice, sans interface : initialState() puis press(état, touche) → nouvel état.
 * Fonction pure (le hasard est injecté), donc chaque touche et chaque mode se testent seuls.
 *
 * s.scr décrit l'écran : calc (saisie + résultat), menu, list, num, confirm, grid (tableau à remplir),
 * ask (valeurs demandées une à une), sols (solutions), table (valeurs de f et g).
 */
import { evaluate, evaluateAll, evaluateComplex, roundSig } from './evaluate';
import { KEYS, VARS } from './keys';
import { CalcError, cabs, clean, mathError, primeFactors, syntaxError } from './math';
import { DIST_KINDS, EQN_TYPES, LISTS, menuPage } from './menus';
import { BASES, distribution, evaluateBase, solveInequality, solvePolynomial, solveSystem, tableValues } from './modes';
import { LINE_OF, TEMPLATE_OF, deleteAt, enclosing, insertShape, isOpen, toSource as source, verticalMove } from './natural';
import { evaluateObjects } from './objects';
import { DEFAULT_PREFS, parseFormat, sanitizePrefs } from './prefs';
import { statContext } from './statVars';

const MAX_TOKENS = 99;
const MAX_STAT_ROWS = 80;
const MAX_HISTORY = 20;
const CALC = { t: 'calc' };
const EMPTY_VARS = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, X: 0, Y: 0, M: 0, ans: 0, pre: 0 };
const RELATIONS = ['=', '≠', '>', '<', '≥', '≤'];
/** Saisis juste après un résultat, ces éléments s'appliquent à Ans. */
const CONTINUES = new Set(['+', '-', '×', '÷', '^', '²', '³', '⁻¹', '!', '%', '⌟', 'nPr', 'nCr', '℞', '⎷(', '⏨', '∠', '•', 'ᵒ', 'ʳ', 'ᵍ', 'and', 'or', 'xor', 'xnor', 'S_t', 'S_xh', 'S_xh1', 'S_xh2', 'S_yh', '►r∠θ', '►a+bi', ...RELATIONS]);
const BASE_TOKEN = /^([0-9A-F]|[+\-−×÷()]|and|or|xor|xnor|not\(|neg\(|[dhbo]|ans)$/;
const HEX_KEYS = { neg: 'A', dms: 'B', hyp: 'C', sin: 'D', cos: 'E', tan: 'F' };

const modeDefaults = () => ({
  stat: { type: '1VAR', rows: [] },
  eqn: { id: 'LIN2', cells: {} },
  ineq: { deg: 2, sign: '>', cells: {} },
  dist: { id: 'NORM_PDF', values: [] },
  tab: { f: [], g: [], start: 1, end: 5, step: 1 },
  objects: {},
  base: 'DEC',
});

export const initialState = (rawPrefs) => {
  const p = sanitizePrefs(rawPrefs);
  return enterMode({
    shell: p.palette, unit: p.unit, format: p.format, io: p.io, fracMode: p.fracMode,
    vars: { ...EMPTY_VARS }, hist: [], off: false, ...modeDefaults(), ...cleared,
  }, p.mode);
};

/** Remise à l'écran : allumée, en mode COMP, sans menu ouvert. Mémoires, données et calcul en cours restent. */
export const wake = (s) => {
  const on = s.off ? { ...s, off: false } : s;
  if (on.mode !== 'COMP') return enterMode(on, 'COMP');
  return isModal(on.scr) ? { ...closeModal(on), pend: null } : on;
};

export const prefsOf = (s) => ({ palette: s.shell, unit: s.unit, format: s.format, io: s.io, fracMode: s.fracMode, mode: s.mode });

/** Saisie vide, sans résultat, sans touche de modification en attente. */
const cleared = { buf: [], cur: 0, overwrite: false, res: null, err: null, shift: false, alpha: false, pend: null, calcVars: null, histAt: null };

const enterMode = (s, mode) => {
  const next = { ...s, ...cleared, mode, scr: CALC, back: CALC, tab: { ...s.tab, step: s.tab.step || 1 } };
  switch (mode) {
    case 'STAT': return openMenu(next, 'STATTYPE');
    case 'EQN': return openMenu(next, 'EQN');
    case 'INEQ': return openMenu(next, 'INEQ');
    case 'DIST': return openMenu(next, 'DIST');
    case 'MATRIX': return openMenu(next, 'MATDIMSEL');
    case 'VECTOR': return openMenu(next, 'VCTDIMSEL');
    case 'TABLE': return { ...next, scr: { t: 'fx', which: 'f' }, buf: s.tab.f, cur: s.tab.f.length };
    case 'BASE': return { ...next, base: 'DEC' };
    default: return next;
  }
};

const isModal = (scr) => ['menu', 'list', 'num', 'confirm'].includes(scr.t);
/** Un menu garde l'écran d'où il vient, pour y insérer son choix ou y revenir avec AC. */
const openMenu = (s, name) => ({ ...s, err: null, back: isModal(s.scr) ? s.back : s.scr, scr: { t: 'menu', name, page: 0 } });
const openModal = (s, scr) => ({ ...s, err: null, back: isModal(s.scr) ? s.back : s.scr, scr });
const closeModal = (s) => (isModal(s.scr) ? { ...s, scr: s.back } : s);

// ---------------------------------------------------------------- saisie

/** Fractions empilées, racines à barre… partout où l'écran a la hauteur pour les montrer. */
const isNatural = (s) => s.io === 'math' && s.mode !== 'BASE' && ['calc', 'fx', 'ask'].includes(s.scr.t);
/** Ces éléments séparent des lignes ou des membres : ils n'ont pas de sens à l'intérieur d'une case. */
const TOP_ONLY = new Set([':', '℞', '►r∠θ', '►a+bi', ...RELATIONS]);

const insert = (s0, asked) => {
  let s = closeModal(s0);
  const token = isNatural(s) ? asked : LINE_OF[asked] ?? asked;
  const shape = isNatural(s) ? TEMPLATE_OF[token] : undefined;
  if (s.err) return s;
  if (TOP_ONLY.has(token) && !s.res && enclosing(s.buf, s.cur).length) return s;
  if (s.scr.t === 'sols' || s.scr.t === 'table') return s;
  if (s.mode === 'BASE' && s.scr.t === 'calc' && !BASE_TOKEN.test(token)) return s;
  if (s.res) {
    const follow = CONTINUES.has(token) && !s.res.isBool && shape !== '{root';
    const ansToken = s.res.k === 'mat' ? 'MatAns' : s.res.k === 'vec' ? 'VctAns' : 'ans';
    s = { ...s, res: null, buf: follow ? [ansToken] : [], cur: follow ? 1 : 0, calcVars: null };
  }
  if (shape) {
    const next = insertShape(s.buf, s.cur, shape);
    return next.buf.length > MAX_TOKENS ? s : { ...s, ...next, histAt: null };
  }
  const buf = s.buf.slice();
  const over = buf[s.cur];
  if (s.overwrite && over !== undefined && !isOpen(over) && over !== '|' && over !== '}') buf.splice(s.cur, 1, token);
  else {
    if (buf.length >= MAX_TOKENS) return s;
    buf.splice(s.cur, 0, token);
  }
  return { ...s, buf, cur: s.cur + 1, histAt: null };
};

const recurring = (s) => {
  // Première pression : ouvre la période ; seconde pression : la ferme.
  const before = s.buf.slice(0, s.cur);
  return insert(s, before.lastIndexOf('[') > before.lastIndexOf(']') ? ']' : '[');
};

const remove = (s) => {
  if (s.err) return s;
  if (s.res) return { ...s, res: null, cur: s.buf.length };
  if (s.scr.t === 'grid' && s.buf.length === 0) return deleteRow(s);
  if (s.buf.length === 0) return s;
  return { ...s, ...deleteAt(s.buf, s.cur) };
};

const split = (tokens, sep) => tokens.reduce((parts, t) => {
  if (t === sep) parts.push([]);
  else parts[parts.length - 1].push(t);
  return parts;
}, [[]]);

// ---------------------------------------------------------------- calcul

const envOf = (s, random) => {
  const ctx = s.mode === 'STAT' ? statContext(s.stat.type, s.stat.rows) : { vars: {}, stat: null };
  return { unit: s.unit, vars: { ...s.vars, ...ctx.vars }, stat: ctx.stat, format: parseFormat(s.format), random, objects: s.objects };
};

const inRange = (x) => {
  if (!Number.isFinite(x) || Math.abs(x) >= 1e100) throw mathError();
  return Math.abs(x) < 1e-99 ? 0 : x;
};

const startView = (s) => (s.io === 'math' && parseFormat(s.format).mode === 'norm' ? 'exact' : 'dec');
const real = (s, v) => ({ k: 'real', v: inRange(v), view: startView(s) });
const withAns = (vars, v) => ({ ...vars, pre: vars.ans, ans: v });

const compare = (a, rel, b) => {
  const same = Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  switch (rel) {
    case '=': return same;
    case '≠': return !same;
    case '>': return !same && a > b;
    case '<': return !same && a < b;
    case '≥': return same || a > b;
    default: return same || a < b;
  }
};

/** Calcule une suite de tokens. Retourne { res, vars, objects? }. */
const compute = (s, tokens, random) => {
  if (tokens.length === 0) throw syntaxError();
  const env = envOf(s, random);
  const { vars } = s;
  if (s.mode === 'BASE') {
    const v = evaluateBase(source(tokens), BASES[s.base], typeof vars.ans === 'number' ? Math.trunc(vars.ans) : 0);
    return { res: { k: 'base', v }, vars: withAns(vars, v) };
  }
  if (s.mode === 'CMPLX') {
    const last = tokens[tokens.length - 1];
    const forced = last === '►r∠θ' || last === '►a+bi' ? last : null;
    const z = evaluateComplex(source(forced ? tokens.slice(0, -1) : tokens), env);
    inRange(cabs(z));
    const tidy = { re: clean(roundSig(z.re)), im: clean(roundSig(z.im)) };
    if (tidy.im === 0) return { res: real(s, tidy.re), vars: withAns(vars, tidy.re) };
    return { res: { k: 'cplx', v: tidy, polar: forced === '►r∠θ', view: startView(s) }, vars: withAns(vars, tidy) };
  }
  if (s.mode === 'MATRIX' || s.mode === 'VECTOR') {
    const v = evaluateObjects(source(tokens), env);
    if (typeof v === 'number') return { res: real(s, v), vars: withAns(vars, v) };
    const isMat = Boolean(v.m);
    return {
      res: { k: isMat ? 'mat' : 'vec', rows: isMat ? v.m : [v.v], r: 0, c: 0 },
      vars,
      objects: { ...s.objects, [isMat ? 'MatAns' : 'VctAns']: v },
    };
  }
  if (s.mode === 'VERIF') {
    const rels = tokens.filter((t) => RELATIONS.includes(t));
    if (rels.length === 0) throw syntaxError();
    const parts = tokens.reduce((acc, t) => {
      if (RELATIONS.includes(t)) acc.push([]);
      else acc[acc.length - 1].push(t);
      return acc;
    }, [[]]).map((p) => evaluate(source(p), env));
    const v = rels.every((rel, i) => compare(parts[i], rel, parts[i + 1]));
    return { res: { k: 'bool', isBool: true, v }, vars };
  }
  if (tokens.includes('℞')) {
    const parts = split(tokens, '℞').map((p) => evaluate(source(p), env));
    if (parts.length !== 2 || parts[1] === 0) throw parts.length === 2 ? mathError() : syntaxError();
    const [a, b] = parts;
    // Hors des entiers positifs, l'appareil fait une division ordinaire.
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return { res: real(s, a / b), vars: withAns(vars, a / b) };
    const q = Math.floor(a / b);
    return { res: { k: 'pair', items: [['Q=', q], ['R=', a - q * b]], view: 'dec' }, vars: withAns(vars, q) };
  }
  if (tokens.includes('=')) {
    // « Y=X²+1 » calcule le membre de droite et le range dans Y.
    const [left, ...right] = split(tokens, '=');
    if (right.length !== 1 || left.length !== 1 || !VARS.includes(left[0])) throw syntaxError();
    const v = inRange(evaluate(source(right[0]), env));
    return { res: real(s, v), vars: withAns({ ...vars, [left[0]]: v }, v) };
  }
  const values = evaluateAll(source(tokens), env).map((v) => inRange(clean(v) === 0 && Math.abs(v) < 1e-90 ? 0 : v));
  if (values.length === 2) {
    const labels = tokens[0] === 'Pol(' ? ['r=', 'θ='] : ['X=', 'Y='];
    const [X, Y] = values.map(roundSig);
    return { res: { k: 'pair', items: [[labels[0], X], [labels[1], Y]], view: startView(s) }, vars: withAns({ ...vars, X, Y }, X) };
  }
  return { res: real(s, values[0]), vars: withAns(vars, values[0]) };
};

const fail = (s, e) => {
  if (!(e instanceof CalcError)) return { ...s, err: 'Math ERROR', res: null };
  return { ...s, err: e.message, res: null };
};
const guard = (s, fn) => {
  try {
    return fn();
  } catch (e) {
    return fail(s, e);
  }
};

/** Exécute la ligne, instruction par instruction quand elle contient des « : ». */
const execute = (s, random, step = 0) => guard(s, () => {
  const parts = split(s.buf, ':');
  const out = compute(s, parts[step], random);
  const res = { ...out.res, more: step + 1 < parts.length ? step + 1 : null };
  const last = s.hist[s.hist.length - 1];
  const hist = step > 0 || (last && last.join('') === s.buf.join('')) ? s.hist : [...s.hist, s.buf].slice(-MAX_HISTORY);
  return { ...s, res, err: null, vars: out.vars, objects: out.objects ?? s.objects, hist, histAt: null };
});

/** Valeur de la saisie en cours (case de tableau, valeur demandée). */
const entered = (s, random) => inRange(evaluate(source(s.buf), envOf(s, random)));

// ---------------------------------------------------------------- tableaux à remplir

/** Description du tableau affiché : colonnes, nombre de lignes, lecture et écriture d'une case. */
export const gridSpec = (s) => {
  const { kind, name } = s.scr;
  if (kind === 'stat') {
    const cols = s.stat.type === '1VAR' ? ['X', 'FREQ'] : ['X', 'Y'];
    return { cols, rows: Math.min(MAX_STAT_ROWS, s.stat.rows.length + 1), numbered: true, get: (r, c) => s.stat.rows[r]?.[c] ?? null };
  }
  if (kind === 'object') {
    const rows = s.objects[name].m ?? [s.objects[name].v];
    return { title: name, cols: rows[0].map(() => ''), rows: rows.length, get: (r, c) => rows[r][c] };
  }
  const def = kind === 'eqn'
    ? EQN_TYPES.find((t) => t.id === s.eqn.id)
    : { rows: 1, cols: ['a', 'b', 'c', 'd'].slice(0, s.ineq.deg + 1) };
  return { cols: def.cols, rows: def.rows, get: (r, c) => s[kind].cells[`${r},${c}`] ?? 0 };
};

const setCell = (s, v) => {
  const { kind, name, r, c } = s.scr;
  if (kind === 'stat') {
    const rows = s.stat.rows.map((row) => row.slice());
    if (!rows[r]) rows[r] = [0, s.stat.type === '1VAR' ? 1 : 0];
    rows[r][c] = v;
    return { ...s, stat: { ...s.stat, rows } };
  }
  if (kind === 'object') {
    const old = s.objects[name];
    const put = (row) => row.map((x, j) => (j === c ? v : x));
    const next = old.m ? { m: old.m.map((row, i) => (i === r ? put(row) : row)) } : { v: put(old.v) };
    return { ...s, objects: { ...s.objects, [name]: next } };
  }
  return { ...s, [kind]: { ...s[kind], cells: { ...s[kind].cells, [`${r},${c}`]: v } } };
};

const openGrid = (s, kind, name) => ({ ...s, ...cleared, scr: { t: 'grid', kind, name, r: 0, c: 0 } });

const deleteRow = (s) => {
  if (s.scr.kind !== 'stat' || !s.stat.rows[s.scr.r]) return s;
  return { ...s, stat: { ...s.stat, rows: s.stat.rows.filter((_, i) => i !== s.scr.r) } };
};

const moveInGrid = (s, dr, dc) => {
  const { rows, cols } = gridSpec(s);
  const r = Math.min(Math.max(0, s.scr.r + dr), rows - 1);
  const c = Math.min(Math.max(0, s.scr.c + dc), cols.length - 1);
  return { ...s, buf: [], cur: 0, scr: { ...s.scr, r, c } };
};

const gridEnter = (s, random) => {
  const { kind } = s.scr;
  if (s.buf.length === 0) {
    if (kind === 'eqn') return solveEqn(s);
    if (kind === 'ineq') return solveIneq(s);
  }
  return guard(s, () => {
    const filled = s.buf.length ? setCell(s, entered(s, random)) : s;
    const { rows, cols } = gridSpec(filled);
    const { r, c } = filled.scr;
    // Données statistiques : on descend dans la colonne ; ailleurs on lit la ligne puis la suivante.
    if (kind === 'stat') return moveInGrid(filled, 1, 0);
    if (c < cols.length - 1) return moveInGrid(filled, 0, 1);
    if (r < rows - 1) return { ...moveInGrid(filled, 1, 0), scr: { ...filled.scr, r: r + 1, c: 0 } };
    return { ...filled, buf: [], cur: 0 };
  });
};

const cellsOf = (s, kind) => {
  const spec = gridSpec({ ...s, scr: { t: 'grid', kind } });
  return Array.from({ length: spec.rows }, (_, r) => spec.cols.map((__, c) => spec.get(r, c)));
};

const solveEqn = (s) => guard(s, () => {
  const def = EQN_TYPES.find((t) => t.id === s.eqn.id);
  const rows = cellsOf(s, 'eqn');
  let items;
  if (def.rows > 1) {
    const xs = solveSystem(rows.map((row) => row.slice(0, -1)), rows.map((row) => row[row.length - 1]));
    items = xs.map((x, i) => ({ label: `${'XYZ'[i]}=`, v: clean(roundSig(x)) }));
  } else {
    const [coeffs] = rows;
    const roots = solvePolynomial(coeffs).map((z) => ({ re: polish(coeffs, z), im: clean(z.im) }));
    if (def.id === 'CUBIC') roots.sort((a, b) => (a.im !== 0) - (b.im !== 0) || a.re - b.re);
    // Racine double : une seule solution affichée, comme sur l'appareil.
    const distinct = roots.filter((z, i) => !roots.slice(0, i).some((w) => Math.abs(w.re - z.re) < 1e-6 * Math.max(1, Math.abs(z.re)) && Math.abs(w.im - z.im) < 1e-6));
    items = distinct.map((z, i) => ({ label: distinct.length > 1 ? `X${'₁₂₃'[i]}=` : 'X=', v: z.im === 0 ? z.re : z }));
    if (def.id === 'QUAD') {
      const [a, b, c] = coeffs;
      const kind = a > 0 ? 'Min' : 'Max';
      items.push({ label: `X-Value ${kind}=`, v: roundSig(-b / (2 * a)) + 0 }, { label: `Y-Value ${kind}=`, v: roundSig(c - (b * b) / (4 * a)) + 0 });
    }
  }
  return { ...s, buf: [], cur: 0, scr: { t: 'sols', from: 'eqn', items, i: 0, view: startView(s) } };
});

/** Affine une racine réelle (Newton) : la méthode générale laisse un bruit de l'ordre de 1e-8 sur les racines multiples. */
const polish = (coeffs, z) => {
  if (z.im !== 0) return clean(z.re);
  const p = (x) => coeffs.reduce((acc, k) => acc * x + k, 0);
  const near = Number(z.re.toPrecision(8));
  return clean(p(near) === 0 ? near : z.re);
};

const solveIneq = (s) => guard(s, () => {
  const [coeffs] = cellsOf(s, 'ineq');
  if (coeffs[0] === 0) throw mathError();
  const intervals = solveInequality(coeffs, { '≥': '>=', '≤': '<=' }[s.ineq.sign] ?? s.ineq.sign).map((iv) => ({
    ...iv,
    lo: iv.lo === null ? null : polish(coeffs, { re: iv.lo, im: 0 }),
    hi: iv.hi === null ? null : polish(coeffs, { re: iv.hi, im: 0 }),
  }));
  return { ...s, buf: [], cur: 0, scr: { t: 'sols', from: 'ineq', intervals: mergeTouching(intervals), scroll: 0, view: startView(s) } };
});

/** x² ≥ 0 donne ]−∞;0] et [0;+∞[ : les deux morceaux se touchent, c'est ℝ entier. */
const mergeTouching = (list) => list.reduce((out, iv) => {
  const prev = out[out.length - 1];
  if (prev && prev.hi !== null && prev.hi === iv.lo && (prev.hiInc || iv.loInc)) {
    out[out.length - 1] = { ...prev, hi: iv.hi, hiInc: iv.hiInc };
  } else out.push(iv);
  return out;
}, []);

// ---------------------------------------------------------------- valeurs demandées une à une

/** labels et values vont de pair ; line garde l'expression à calculer une fois les valeurs saisies. */
const ask = (s, purpose, labels, values) => ({
  ...s, buf: [], cur: 0, res: null, err: null, scr: { t: 'ask', purpose, labels, values, i: 0, line: s.buf },
});

const askEnter = (s, random) => guard(s, () => {
  const { labels, i } = s.scr;
  const values = s.scr.values.slice();
  if (s.buf.length) values[i] = entered(s, random);
  if (i + 1 < labels.length) return { ...s, buf: [], cur: 0, scr: { ...s.scr, values, i: i + 1 } };
  return finishAsk({ ...s, buf: [], cur: 0 }, { ...s.scr, values }, random);
});

const finishAsk = (s, scr, random) => {
  const { purpose, labels, values, line } = scr;
  if (purpose === 'dist') {
    const kind = DIST_KINDS.find((d) => d.id === s.dist.id);
    const next = { ...s, dist: { id: kind.id, values } };
    try {
      const v = distribution(kind.id, kind.order.map((k) => values[k]));
      return { ...next, vars: withAns(s.vars, v), scr: { t: 'sols', from: 'dist', items: [{ label: kind.id === 'NORM_INV' ? 'xInv=' : kind.id.endsWith('PD') || kind.id.endsWith('PDF') ? 'p=' : 'P=', v }], i: 0, view: 'dec' } };
    } catch (e) {
      return { ...fail(next, e), scr: { ...scr, i: 0 } };
    }
  }
  if (purpose === 'table') {
    const [start, end, step] = values;
    const next = { ...s, tab: { ...s.tab, start, end, step } };
    try {
      const env = envOf(s, random);
      const f = tableValues(source(s.tab.f), { start, end, step }, env);
      const g = s.tab.g.length ? tableValues(source(s.tab.g), { start, end, step }, env) : null;
      return { ...next, scr: { t: 'table', rows: f.map((row, k) => [row.x, row.y, ...(g ? [g[k].y] : [])]), r: 0, c: 0 } };
    } catch (e) {
      return { ...fail(next, e), scr: { ...scr, i: 0 } };
    }
  }
  const vars = { ...s.vars };
  labels.forEach((label, k) => { vars[label.replace('?', '')] = values[k]; });
  const ready = { ...s, vars, buf: line, cur: line.length, scr: CALC };
  if (purpose === 'calc') return { ...execute(ready, random), calcVars: labels };
  return solveForX(ready, random);
};

const variablesIn = (tokens) => [...new Set(tokens.filter((t) => VARS.includes(t)))];

const startCalc = (s) => {
  if (s.scr.t !== 'calc' || s.err || !['COMP', 'CMPLX', 'VERIF', 'STAT'].includes(s.mode) || s.buf.length === 0) return s;
  // « Y=X²+1 » : Y reçoit le résultat, on ne le demande pas.
  const eq = s.mode !== 'VERIF' && s.buf[1] === '=';
  const list = variablesIn(eq ? s.buf.slice(2) : s.buf);
  if (list.length === 0) return s;
  return ask(s, 'calc', list.map((v) => `${v}?`), list.map((v) => s.vars[v]));
};

const startSolve = (s) => {
  if (s.scr.t !== 'calc' || s.err || s.mode !== 'COMP' || s.buf.length === 0) return s;
  if (!s.buf.includes('X')) return { ...s, err: 'Variable ERROR', res: null };
  const others = variablesIn(s.buf).filter((v) => v !== 'X');
  return ask(s, 'solve', [...others, 'X'].map((v) => `${v}?`), [...others, 'X'].map((v) => s.vars[v]));
};

/** Résout L(X) = R(X) à partir de la valeur de X : Newton, puis recherche d'un changement de signe. */
const solveForX = (s, random) => guard(s, () => {
  const sides = split(s.buf, '=');
  if (sides.length > 2) throw syntaxError();
  const env = envOf(s, random);
  const sideAt = (tokens, X) => evaluate(source(tokens), { ...env, vars: { ...env.vars, X } });
  const g = (X) => sideAt(sides[0], X) - (sides[1] ? sideAt(sides[1], X) : 0);
  const safe = (X) => {
    try {
      const v = g(X);
      return Number.isFinite(v) ? v : NaN;
    } catch (e) {
      if (e instanceof CalcError && e.kind === 'syntax') throw e;
      return NaN;
    }
  };
  const newton = (from) => {
    let x = from;
    for (let n = 0; n < 60; n += 1) {
      const v = safe(x);
      if (Number.isNaN(v)) return NaN;
      if (v === 0) return x;
      const h = 1e-6 * Math.max(1, Math.abs(x));
      const slope = (safe(x + h) - safe(x - h)) / (2 * h);
      if (!Number.isFinite(slope) || slope === 0) return NaN;
      const next = x - v / slope;
      if (Math.abs(next - x) <= 1e-15 * Math.max(1, Math.abs(next))) return next;
      x = next;
    }
    return Math.abs(safe(x)) < 1e-9 ? x : NaN;
  };
  const bisect = (from) => {
    let [lo, flo] = [NaN, NaN];
    const spots = Array.from({ length: 401 }, (_, k) => from + (k - 200) / 4).concat(Array.from({ length: 61 }, (_, k) => from + (k < 30 ? -1 : 1) * 2 ** (6 + Math.abs(k - 30)))).sort((a, b) => a - b);
    for (const x of spots) {
      const v = safe(x);
      if (v === 0) return x;
      if (!Number.isNaN(v) && !Number.isNaN(flo) && Math.sign(v) !== Math.sign(flo)) {
        let [a, b] = [lo, x];
        for (let n = 0; n < 200; n += 1) {
          const mid = (a + b) / 2;
          const m = safe(mid);
          if (m === 0) return mid;
          if (Math.sign(m) === Math.sign(flo)) a = mid;
          else b = mid;
        }
        // Un changement de signe sur un pôle (1/X) n'est pas une racine.
        if (Math.abs(safe(a)) < 1e-6) return a;
      }
      [lo, flo] = [x, v];
    }
    return NaN;
  };
  const start = s.vars.X;
  const usable = (x) => Number.isFinite(x) && Math.abs(safe(x)) < 1e-6 * Math.max(1, Math.abs(x));
  let x = newton(start);
  if (!usable(x)) x = newton(start + 1);
  if (!usable(x)) x = bisect(start);
  if (!usable(x)) throw new CalcError("Can't Solve", 'math');
  const rounded = Number(x.toPrecision(12));
  const v = Math.abs(safe(rounded)) <= Math.abs(safe(x)) + 1e-13 ? rounded : x;
  return { ...s, vars: withAns({ ...s.vars, X: v }, v), res: { k: 'pair', items: [['X=', v], ['L-R=', clean(safe(v))]], view: startView(s) } };
});

// ---------------------------------------------------------------- TABLE

const tableEnter = (s) => {
  const { which } = s.scr;
  if (which === 'f') {
    if (s.buf.length === 0) return s;
    return { ...s, tab: { ...s.tab, f: s.buf }, buf: s.tab.g, cur: s.tab.g.length, scr: { t: 'fx', which: 'g' } };
  }
  const tab = { ...s.tab, g: s.buf };
  return ask({ ...s, tab }, 'table', ['Start?', 'End?', 'Step?'], [tab.start, tab.end, tab.step]);
};
const backToF = (s) => ({ ...s, ...cleared, scr: { t: 'fx', which: 'f' }, buf: s.tab.f, cur: s.tab.f.length });

// ---------------------------------------------------------------- résultat affiché

/** Valeur réelle que S⇔D, ENG et ° ' " transforment. */
const mapView = (s, fn) => {
  if (s.res && ['real', 'pair', 'cplx'].includes(s.res.k)) return { ...s, res: { ...s.res, view: fn(s.res.view, s.res.k === 'real' ? s.res.v : null) } };
  if (s.scr.t === 'sols') return { ...s, scr: { ...s.scr, view: fn(s.scr.view, null) } };
  return s;
};

const toggleExact = (view) => (view === 'exact' || view === 'mixed' ? 'dec' : 'exact');

const engShift = (s, dir) => {
  if (s.res?.k !== 'real' || s.res.v === 0) return s;
  const { view, v } = s.res;
  const natural = Math.floor(Math.floor(Math.log10(Math.abs(v))) / 3) * 3;
  const eng = typeof view === 'object' && 'eng' in view ? view.eng + dir * 3 : dir < 0 ? natural : natural + 3;
  return { ...s, res: { ...s.res, view: { eng } } };
};

const factorize = (s, random) => {
  const ready = s.res ? s : s.buf.length ? execute(s, random) : s;
  if (ready.err || ready.res?.k !== 'real') return ready;
  return guard(ready, () => {
    primeFactors(ready.res.v);
    return { ...ready, res: { ...ready.res, view: ready.res.view === 'fact' ? startView(s) : 'fact' } };
  });
};

const memoryAdd = (s, sign, random) => {
  const done = s.res ? s : s.buf.length ? execute(s, random) : s;
  if (done.err || !done.res || typeof done.vars.ans !== 'number') return done;
  const v = typeof done.res.v === 'number' ? done.res.v : done.vars.ans;
  return guard(done, () => ({ ...done, vars: { ...done.vars, M: inRange(done.vars.M + sign * v) }, res: { ...done.res, note: sign > 0 ? 'M+' : 'M-' } }));
};

/** STO et RCL attendent une touche à lettre rouge (A à F, X, Y, M). */
const storeOrRecall = (s, letter, random) => {
  const task = s.pend;
  const ready = { ...s, pend: null };
  if (task === 'RCL') {
    const v = s.vars[letter];
    if (s.scr.t !== 'calc' || (s.buf.length && !s.res)) return insert(ready, letter);
    return { ...ready, buf: [letter], cur: 1, res: typeof v === 'number' ? real(s, v) : { k: 'cplx', v, view: 'dec' }, vars: { ...s.vars, ans: v, pre: s.vars.ans } };
  }
  if (s.scr.t !== 'calc') return ready;
  const done = ready.res ? ready : ready.buf.length ? execute(ready, random) : ready;
  if (done.err) return done;
  const v = done.vars.ans;
  const res = done.res ?? (typeof v === 'number' ? real(s, v) : { k: 'cplx', v, view: 'dec' });
  return { ...done, vars: { ...done.vars, [letter]: v }, res: { ...res, note: `►${letter}` }, buf: done.buf.length ? done.buf : ['ans'] };
};

// ---------------------------------------------------------------- choix d'un menu

const objectName = (name) => (name.startsWith('Mat') ? 'MATDIM' : 'VCTDIM');

const choose = (s, action, random) => {
  const at = action.indexOf(':');
  const verb = at < 0 ? action : action.slice(0, at);
  const arg = action.slice(at + 1);
  const home = closeModal(s);
  switch (verb) {
    case 'i': return insert(s, arg);
    case 'menu': return openMenu(s, arg);
    case 'mode': return enterMode(s, arg);
    case 'io': return { ...home, io: arg };
    case 'unit': return { ...home, unit: arg };
    case 'frac': return { ...home, fracMode: arg };
    case 'format': return { ...home, format: arg };
    case 'digits': return openModal(s, { t: 'num', kind: arg });
    case 'shell': return { ...home, shell: arg };
    case 'confirm': return openModal(s, { t: 'confirm', what: arg });
    case 'eqn': return openGrid({ ...s, eqn: { id: arg, cells: {} } }, 'eqn');
    case 'ineq': return openMenu({ ...s, ineq: { ...s.ineq, deg: Number(arg), cells: {} } }, 'INEQSIGN');
    case 'sign': return openGrid({ ...s, ineq: { ...s.ineq, sign: arg } }, 'ineq');
    case 'dist': {
      const kind = DIST_KINDS.find((d) => d.id === arg);
      const preset = { σ: 1, μ: 0 };
      return ask({ ...s, dist: { id: arg, values: [] }, ...cleared }, 'dist', kind.args.map((a) => `${a}?`), kind.args.map((a) => preset[a] ?? 0));
    }
    case 'stat': {
      // Passer d'une à deux variables change le sens de la seconde colonne : on repart de zéro.
      const same = (arg === '1VAR') === (s.stat.type === '1VAR');
      return openGrid({ ...s, stat: { type: arg, rows: same ? s.stat.rows : [] } }, 'stat');
    }
    case 'statdata': return openGrid(s, 'stat');
    case 'dim': return { ...openMenu(s, objectName(arg)), pick: arg };
    case 'edit': return s.objects[arg] ? openGrid(s, 'object', arg) : { ...openMenu(s, objectName(arg)), pick: arg };
    case 'size': {
      const [r, c] = arg.split(',').map(Number);
      const row = () => Array(c).fill(0);
      const value = s.pick.startsWith('Mat') ? { m: Array.from({ length: r }, row) } : { v: row() };
      return openGrid({ ...s, objects: { ...s.objects, [s.pick]: value } }, 'object', s.pick);
    }
    default: return s;
  }
};

const resetAll = (s, what) => {
  const d = DEFAULT_PREFS;
  const setup = what === 'Memory' ? {} : { unit: d.unit, format: d.format, io: d.io, fracMode: d.fracMode };
  const memory = what === 'Setup' ? {} : { vars: { ...EMPTY_VARS } };
  if (what === 'All') return enterMode({ ...s, ...setup, ...memory, ...modeDefaults(), hist: [] }, 'COMP');
  return { ...closeModal(s), ...setup, ...memory, ...cleared };
};

const digitInModal = (s, d, random) => {
  const { scr } = s;
  if (scr.t === 'menu') {
    const item = menuPage(s, scr.name, scr.page).items[d - 1];
    return item ? choose(s, item[1], random) : s;
  }
  if (scr.t === 'num') {
    if (scr.kind === 'norm') return d === 1 || d === 2 ? { ...closeModal(s), format: `norm${d}` } : s;
    return { ...closeModal(s), format: `${scr.kind}${d}` };
  }
  if (scr.t === 'list') {
    const typed = `${scr.typed}${d}`;
    if (typed.length < 2) return { ...s, scr: { ...scr, typed } };
    const k = Number(typed);
    if (k < 1 || k > 40) return { ...s, scr: { ...scr, typed: '' } };
    return insertPostfix(closeModal(s), `${LISTS[scr.name].prefix}${typed}`);
  }
  return s;
};
/** Une conversion choisie après un résultat s'applique à ce résultat. */
const insertPostfix = (s, token) => (token.startsWith('Cnv') && s.res ? insert({ ...s, res: null, buf: ['ans'], cur: 1 }, token) : insert(s, token));

// ---------------------------------------------------------------- flèches

const pageMove = (s, dir) => {
  const { scr } = s;
  if (scr.t === 'menu') {
    const { pages } = menuPage(s, scr.name, scr.page);
    return { ...s, scr: { ...scr, page: Math.min(Math.max(0, scr.page + dir), pages - 1) } };
  }
  if (scr.t === 'list') return { ...s, scr: { ...scr, page: Math.min(Math.max(0, scr.page + dir), 9) } };
  return s;
};

/** ▲ ▼ : calculs précédents. Le dernier de la liste est celui qui est affiché avec son résultat. */
const recall = (s, dir) => {
  const at = (s.histAt ?? (s.res ? s.hist.length - 1 : s.hist.length)) + dir;
  if (at < 0 || at >= s.hist.length) return s;
  return { ...s, buf: s.hist[at], cur: s.hist[at].length, histAt: at, res: null, calcVars: null };
};

const arrow = (s, dx, dy) => {
  if (s.err) return dx ? { ...s, err: null, cur: dx > 0 ? 0 : s.buf.length } : s;
  const { scr } = s;
  if (isModal(scr)) return pageMove(s, dy || dx);
  if (s.res) {
    if (s.res.k === 'mat' || s.res.k === 'vec') {
      const { rows, r, c } = s.res;
      return { ...s, res: { ...s.res, r: Math.min(Math.max(0, r + dy), rows.length - 1), c: Math.min(Math.max(0, c + dx), rows[0].length - 1) } };
    }
    // ◀ reprend la ligne par la fin, ▶ par le début.
    if (dx) return { ...s, res: null, cur: dx > 0 ? 0 : s.buf.length, calcVars: null };
    return recall(s, dy);
  }
  if (scr.t === 'sols') {
    if (scr.from === 'ineq') return { ...s, scr: { ...scr, scroll: Math.max(0, scr.scroll + dx) } };
    const i = Math.min(Math.max(0, scr.i + dy), scr.items.length - 1);
    return { ...s, scr: { ...scr, i } };
  }
  if (scr.t === 'table') {
    return { ...s, scr: { ...scr, r: Math.min(Math.max(0, scr.r + dy), scr.rows.length - 1), c: Math.min(Math.max(0, scr.c + dx), scr.rows[0].length - 1) } };
  }
  if (scr.t === 'grid' && s.buf.length === 0) return moveInGrid(s, dy, dx);
  if (dx) {
    const to = s.cur + dx;
    // Au bout de la ligne, le curseur fait le tour.
    return { ...s, cur: to < 0 ? s.buf.length : to > s.buf.length ? 0 : to };
  }
  if (scr.t === 'ask' && enclosing(s.buf, s.cur).length === 0) {
    const i = scr.i + dy;
    return i < 0 || i >= scr.labels.length ? s : { ...s, buf: [], cur: 0, scr: { ...scr, i } };
  }
  // Dans une structure, ▲ ▼ passent d'une case à l'autre ; en dehors, elles rappellent les calculs précédents.
  if (enclosing(s.buf, s.cur).length) return { ...s, cur: verticalMove(s.buf, s.cur, dy) ?? s.cur };
  return scr.t === 'calc' ? recall(s, dy) : s;
};

// ---------------------------------------------------------------- touches

const enter = (s, random) => {
  const { scr } = s;
  if (scr.t === 'confirm') return resetAll(s, scr.what);
  if (isModal(scr)) return s;
  if (scr.t === 'grid') return gridEnter(s, random);
  if (scr.t === 'ask') return askEnter(s, random);
  if (scr.t === 'fx') return tableEnter(s);
  if (scr.t === 'sols') {
    if (scr.from === 'eqn') return { ...s, scr: { ...scr, i: (scr.i + 1) % scr.items.length } };
    if (scr.from === 'dist') return choose(s, `dist:${s.dist.id}`, random);
    return openGrid(s, 'ineq');
  }
  if (scr.t === 'table') return s;
  if (s.res?.more) return execute(s, random, s.res.more);
  // Après CALC, « = » redemande les valeurs.
  if (s.res && s.calcVars) return startCalc({ ...s, res: null });
  if (s.buf.length === 0) return s;
  return execute(s, random);
};

const clear = (s) => {
  if (s.err) return s.scr.t === 'calc' ? { ...s, ...cleared } : { ...s, err: null, buf: [], cur: 0 };
  const { scr } = s;
  if (isModal(scr)) return { ...closeModal(s), pend: null };
  if (scr.t === 'sols') {
    if (scr.from === 'dist') return openMenu({ ...s, scr: CALC }, 'DIST');
    return openGrid(s, scr.from);
  }
  if (scr.t === 'table') return backToF(s);
  if (scr.t === 'ask') {
    if (s.buf.length) return { ...s, buf: [], cur: 0 };
    if (scr.purpose === 'dist') return openMenu({ ...s, scr: CALC }, 'DIST');
    if (scr.purpose === 'table') return backToF(s);
    return { ...s, ...cleared, scr: CALC, buf: scr.line, cur: scr.line.length };
  }
  if (scr.t === 'grid') {
    if (s.buf.length) return { ...s, buf: [], cur: 0 };
    // Matrices, vecteurs, statistiques : AC mène à l'écran de calcul, les données restent.
    if (['object', 'stat'].includes(scr.kind)) return { ...s, ...cleared, scr: CALC };
    return { ...s, [scr.kind]: { ...s[scr.kind], cells: {} }, scr: { ...scr, r: 0, c: 0 } };
  }
  return { ...s, ...cleared };
};

const COMMANDS = {
  MODE: (s) => openMenu(s, 'MODE'),
  SETUP: (s) => openMenu(s, 'SETUP'),
  ON: (s) => ({ ...enterMode(s, s.mode), off: false }),
  OFF: (s) => ({ ...s, ...cleared, scr: isModal(s.scr) ? s.back : s.scr, off: true }),
  UP: (s) => arrow(s, 0, -1),
  DOWN: (s) => arrow(s, 0, 1),
  LEFT: (s) => arrow(s, -1, 0),
  RIGHT: (s) => arrow(s, 1, 0),
  CALC: startCalc,
  SOLVE: startSolve,
  RECUR: recurring,
  HYP: (s) => openMenu(s, 'HYP'),
  DRG: (s) => openMenu(s, 'DRG'),
  CLR: (s) => openMenu(s, 'CLR'),
  CONST: (s) => openModal(s, { t: 'list', name: 'CONST', page: 0, typed: '' }),
  CONV: (s) => openModal(s, { t: 'list', name: 'CONV', page: 0, typed: '' }),
  // Un menu propre à un mode ne s'ouvre que dans ce mode, comme sur l'appareil.
  MATRIX: (s) => (s.mode === 'MATRIX' ? openMenu(s, 'MATRIX') : s),
  VECTOR: (s) => (s.mode === 'VECTOR' ? openMenu(s, 'VECTOR') : s),
  VERIFY: (s) => (s.mode === 'VERIF' ? openMenu(s, 'VERIFY') : s),
  CMPLX: (s) => (s.mode === 'CMPLX' ? openMenu(s, 'CMPLX') : s),
  BASE: (s) => (s.mode === 'BASE' ? openMenu(s, 'BASE') : s),
  STATDIST: (s) => (s.mode === 'STAT' ? openMenu(s, 'STAT') : s.mode === 'DIST' ? openMenu(s, 'DIST') : s),
  STO: (s) => ({ ...s, pend: 'STO' }),
  RCL: (s) => ({ ...s, pend: 'RCL' }),
  DMS: (s) => (s.res || s.scr.t === 'sols' ? mapView(s, (view) => (view === 'dms' ? startView(s) : 'dms')) : insert(s, '°')),
  FACT: factorize,
  ENG: (s) => (s.mode === 'CMPLX' ? insert(s, 'i') : engShift(s, -1)),
  ENGBACK: (s) => engShift(s, 1),
  SD: (s) => mapView(s, toggleExact),
  MIXED: (s) => mapView(s, (view) => (view === 'mixed' ? 'exact' : 'mixed')),
  MPLUS: (s, random) => (s.scr.t === 'calc' ? memoryAdd(s, 1, random) : s),
  MMINUS: (s, random) => (s.scr.t === 'calc' ? memoryAdd(s, -1, random) : s),
  DEL: (s) => (isModal(s.scr) ? s : remove(s)),
  INS: (s) => ({ ...s, overwrite: !s.overwrite }),
  AC: clear,
  EQ: enter,
  EQDEC: (s, random) => {
    const next = enter(s, random);
    return mapView(next, (view) => (view === 'exact' ? 'dec' : view));
  },
};

/** Appuie sur une touche. random : () => [0 ; 1[, remplaçable dans les tests. */
export const press = (s, id, { random = Math.random } = {}) => {
  const key = KEYS[id];
  if (!key) return s;
  if (s.off) return id === 'on' ? COMMANDS.ON(s) : s;
  if (id === 'shift') return { ...s, shift: !s.shift, alpha: false };
  if (id === 'alpha') return { ...s, alpha: !s.alpha, shift: false };

  const action = (s.shift && key.s) || (s.alpha && key.a) || key.n;
  const plain = { ...s, shift: false, alpha: false };
  // Une erreur se quitte par AC, ON, MODE, ou par ◀ ▶ qui ramènent à la ligne fautive.
  if (s.err && !['AC', 'ON', 'OFF', 'LEFT', 'RIGHT', 'MODE', 'SETUP'].includes(action)) return plain;

  if (s.pend) {
    const letter = key.a?.startsWith('i:') ? key.a.slice(2) : null;
    if (letter && VARS.includes(letter)) return storeOrRecall(plain, letter, random);
    if (!['STO', 'RCL', 'AC', 'ON', 'OFF', 'MODE', 'SETUP'].includes(action)) return plain;
    plain.pend = null;
  }
  if (isModal(s.scr) && /^i:[0-9]$/.test(action)) return digitInModal(plain, Number(action.slice(2)), random);
  // Dans un menu, seules les touches qui le parcourent ou le remplacent agissent.
  if (isModal(s.scr) && (action.startsWith('i:') || ['SD', 'MIXED', 'DMS', 'FACT', 'ENG', 'ENGBACK', 'CALC', 'SOLVE', 'RECUR', 'STO', 'RCL', 'MPLUS', 'MMINUS'].includes(action))) return plain;
  if (s.mode === 'BASE' && s.scr.t === 'calc') {
    if (key.base && !s.shift) return { ...plain, base: key.base };
    if (HEX_KEYS[id] && !s.shift && s.base === 'HEX') return insert(plain, HEX_KEYS[id]);
  }
  if (action.startsWith('i:')) return insert(plain, action.slice(2));
  return COMMANDS[action](plain, random);
};
