/**
 * Modes de la calculatrice hors COMP : BASE-N, STAT, EQN, MATRIX, VECTOR, TABLE, INEQ, VERIF, DIST.
 * Fonctions pures : chaque mode reçoit ses données, retourne ses résultats ou lève un CalcError.
 */
import { evalRealNode, normalizeEnv, roundSig } from './evaluate';
import { parse } from './parser';
import {
  CalcError,
  clean,
  cx,
  det as detOf,
  dimensionError,
  factorial,
  inverse as inverseOf,
  mathError,
  nCr,
  normalCdf,
  normalInv,
  normalPdf,
  polyRoots,
  solveLinear,
  syntaxError,
} from './math';

// ---------------------------------------------------------------- BASE-N

export const BASES = { DEC: 10, HEX: 16, BIN: 2, OCT: 8 };
const INT_MIN = -2147483648;
const INT_MAX = 2147483647;
const WORD = 4294967296;

const checkWord = (n) => {
  if (!Number.isInteger(n) || n < INT_MIN || n > INT_MAX) throw mathError();
  return n;
};

/** Valeur signée sur 32 bits, comme la calculatrice : les bases non décimales lisent jusqu'à 2^32-1. */
const literal = (digits, base) => {
  let v = 0;
  for (const ch of digits) {
    const d = parseInt(ch, 36);
    if (Number.isNaN(d) || d >= base) throw syntaxError();
    v = v * base + d;
  }
  if (base === 10) return checkWord(v);
  if (v >= WORD) throw mathError();
  return v | 0;
};

/** Décompose une saisie en base N en jetons : entier, opérateur, parenthèse, ou mot logique. */
const tokenizeBase = (src, base) => {
  const s = String(src).replace(/\s+/g, '');
  const out = [];
  let i = 0;
  const digitChars = '0123456789ABCDEF'.slice(0, base);
  while (i < s.length) {
    if (s.startsWith('and', i)) { out.push({ t: 'op', v: 'and' }); i += 3; continue; }
    if (s.startsWith('xnor', i)) { out.push({ t: 'op', v: 'xnor' }); i += 4; continue; }
    if (s.startsWith('neg', i)) { out.push({ t: 'op', v: '-' }); i += 3; continue; }
    if (s.startsWith('ans', i)) { out.push({ t: 'ans' }); i += 3; continue; }
    if (s.startsWith('xor', i)) { out.push({ t: 'op', v: 'xor' }); i += 3; continue; }
    if (s.startsWith('not', i)) { out.push({ t: 'op', v: 'not' }); i += 3; continue; }
    if (s.startsWith('or', i)) { out.push({ t: 'op', v: 'or' }); i += 2; continue; }
    const ch = s[i];
    // Préfixe de base : d, h, b, o devant un nombre, quelle que soit la base en cours.
    const forced = { d: 10, h: 16, b: 2, o: 8 }[ch];
    if (forced) {
      const m = /^[0-9A-F]+/.exec(s.slice(i + 1));
      if (!m) throw syntaxError();
      out.push({ t: 'num', v: m[0], base: forced });
      i += 1 + m[0].length;
      continue;
    }
    if ('+-−*×/÷()'.includes(ch)) {
      out.push({ t: 'op', v: { '×': '*', '÷': '/', '−': '-' }[ch] ?? ch });
      i += 1;
      continue;
    }
    if (digitChars.includes(ch) || (base > 10 && /[0-9A-F]/.test(ch))) {
      let j = i;
      while (j < s.length && /[0-9A-F]/.test(s[j])) j += 1;
      const run = s.slice(i, j);
      out.push({ t: 'num', v: run });
      i = j;
      continue;
    }
    throw syntaxError();
  }
  return out;
};

/** Calcule une expression en base N. Les résultats restent des entiers sur 32 bits. */
export const evaluateBase = (src, base, ans = 0) => {
  const toks = tokenizeBase(src, base);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek()?.t === 'op' && peek().v === v;

  const orLevel = () => {
    let a = andLevel();
    while (isOp('or') || isOp('xor') || isOp('xnor')) {
      const op = toks[p].v;
      p += 1;
      const b = andLevel();
      a = op === 'or' ? a | b : op === 'xor' ? a ^ b : ~(a ^ b);
    }
    return a;
  };
  const andLevel = () => {
    let a = addLevel();
    while (isOp('and')) {
      p += 1;
      a &= addLevel();
    }
    return a;
  };
  const addLevel = () => {
    let a = mulLevel();
    for (;;) {
      if (isOp('+')) { p += 1; a = checkWord(a + mulLevel()); }
      else if (isOp('-')) { p += 1; a = checkWord(a - mulLevel()); }
      else return a;
    }
  };
  const mulLevel = () => {
    let a = unaryLevel();
    for (;;) {
      if (isOp('*')) { p += 1; a = checkWord(a * unaryLevel()); }
      else if (isOp('/')) {
        p += 1;
        const b = unaryLevel();
        if (b === 0) throw mathError();
        a = Math.trunc(a / b);
      } else return a;
    }
  };
  const unaryLevel = () => {
    if (isOp('-')) { p += 1; return checkWord(-unaryLevel()); }
    if (isOp('not')) { p += 1; return ~unaryLevel(); }
    return primaryLevel();
  };
  const primaryLevel = () => {
    const k = peek();
    if (!k) throw syntaxError();
    if (k.t === 'num') {
      p += 1;
      return literal(k.v, k.base ?? base);
    }
    if (k.t === 'ans') {
      p += 1;
      return checkWord(ans);
    }
    if (isOp('(')) {
      p += 1;
      const v = orLevel();
      if (!isOp(')')) throw syntaxError();
      p += 1;
      return v;
    }
    throw syntaxError();
  };

  const value = orLevel();
  if (p !== toks.length) throw syntaxError();
  return value;
};

/** Représentation dans les quatre bases (négatifs : complément à deux sur 32 bits, sauf décimal). */
export const baseViews = (value) => ({
  DEC: String(value),
  HEX: (value >>> 0).toString(16).toUpperCase(),
  BIN: (value >>> 0).toString(2),
  OCT: (value >>> 0).toString(8),
});

// ---------------------------------------------------------------- CMPLX

// ---------------------------------------------------------------- STAT

/** Statistiques à une variable : n, Σx, Σx², moyenne, écarts-types, min, max. */
export const statOneVar = (xs) => {
  const n = xs.length;
  if (n < 1) throw mathError();
  const sum = xs.reduce((a, b) => a + b, 0);
  const sumSq = xs.reduce((a, b) => a + b * b, 0);
  const mean = sum / n;
  const popVar = sumSq / n - mean * mean;
  const sampleVar = n > 1 ? (sumSq - n * mean * mean) / (n - 1) : null;
  return {
    n,
    sum,
    sumSq,
    mean,
    sdPop: Math.sqrt(Math.max(0, popVar)),
    sdSample: sampleVar === null ? null : Math.sqrt(Math.max(0, sampleVar)),
    min: Math.min(...xs),
    max: Math.max(...xs),
  };
};

const linearFit = (xs, ys) => {
  const n = xs.length;
  const sx = xs.reduce((a, b) => a + b, 0);
  const sy = ys.reduce((a, b) => a + b, 0);
  const sxy = xs.reduce((a, x, i) => a + x * ys[i], 0);
  const sxx = xs.reduce((a, x) => a + x * x, 0);
  const syy = ys.reduce((a, y) => a + y * y, 0);
  const denom = n * sxx - sx * sx;
  if (denom === 0) throw mathError();
  const B = (n * sxy - sx * sy) / denom;
  const A = (sy - B * sx) / n;
  const rDen = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  const r = rDen === 0 ? null : (n * sxy - sx * sy) / rDen;
  return { A, B, r };
};

/**
 * Régression à deux variables : LIN (y = A + Bx), LOG (y = A + B ln x), EXP (y = A e^{Bx}),
 * PWR (y = A x^B), INV (y = A + B/x), QUAD (y = A + Bx + Cx²).
 */
export const regress = (pairs, type = 'LIN') => {
  if (pairs.length < 2) throw mathError();
  const xs = pairs.map((p) => p[0]);
  const ys = pairs.map((p) => p[1]);
  const n = pairs.length;
  if (type === 'QUAD') {
    const s = (f) => pairs.reduce((a, [x, y]) => a + f(x, y), 0);
    const S = {
      n,
      x: s((x) => x),
      x2: s((x) => x * x),
      x3: s((x) => x ** 3),
      x4: s((x) => x ** 4),
      y: s((_, y) => y),
      xy: s((x, y) => x * y),
      x2y: s((x, y) => x * x * y),
    };
    const M = [
      [S.n, S.x, S.x2],
      [S.x, S.x2, S.x3],
      [S.x2, S.x3, S.x4],
    ];
    const [A, B, C] = solveLinear(M, [S.y, S.xy, S.x2y]);
    return { type, A, B, C, r: null };
  }
  // Chaque modèle se ramène à une droite sur des données transformées (x', y').
  const useLogX = type === 'LOG' || type === 'PWR';
  const useLogY = type === 'EXP' || type === 'PWR' || type === 'ABX';
  if (!['LIN', 'LOG', 'EXP', 'ABX', 'PWR', 'INV'].includes(type)) throw syntaxError();
  if (useLogX && xs.some((x) => x <= 0)) throw mathError();
  if (useLogY && ys.some((y) => y <= 0)) throw mathError();
  if (type === 'INV' && xs.some((x) => x === 0)) throw mathError();
  const tx = useLogX ? xs.map(Math.log) : type === 'INV' ? xs.map((x) => 1 / x) : xs;
  const ty = useLogY ? ys.map(Math.log) : ys;
  const fit = linearFit(tx, ty);
  // ABX : y = A·B^x, donc B = e^b ; EXP : y = A·e^(Bx), B reste b.
  return { type, A: useLogY ? Math.exp(fit.A) : fit.A, B: type === 'ABX' ? Math.exp(fit.B) : fit.B, r: fit.r };
};

/** Valeur prédite ŷ pour une régression ajustée. */
export const predictY = (fit, x) => {
  switch (fit.type) {
    case 'LIN': return fit.A + fit.B * x;
    case 'LOG': return fit.A + fit.B * Math.log(x);
    case 'EXP': return fit.A * Math.exp(fit.B * x);
    case 'ABX': return fit.A * fit.B ** x;
    case 'PWR': return fit.A * x ** fit.B;
    case 'INV': return fit.A + fit.B / x;
    case 'QUAD': return fit.A + fit.B * x + fit.C * x * x;
    default: throw syntaxError();
  }
};

/** x̂ pour une régression linéaire : x = (y − A) / B. */
export const predictX = (fit, y) => {
  if (fit.type !== 'LIN') throw syntaxError();
  if (fit.B === 0) throw mathError();
  return (y - fit.A) / fit.B;
};

// ---------------------------------------------------------------- EQN

/** Système linéaire à n inconnues : rows = matrice des coefficients, consts = second membre. */
export const solveSystem = (rows, consts) => solveLinear(rows, consts);

/** ax² + bx + c = 0 : racines réelles ou complexes conjuguées. */
export const solveQuadratic = (a, b, c) => {
  if (a === 0) throw mathError();
  const disc = b * b - 4 * a * c;
  if (disc >= 0) {
    const q = -(b + Math.sign(b || 1) * Math.sqrt(disc)) / 2;
    const r1 = q / a;
    const r2 = q === 0 ? 0 : c / q;
    return [cx(roundSig(Math.min(r1, r2))), cx(roundSig(Math.max(r1, r2)))];
  }
  // « + 0 » retire le zéro négatif produit par -b/(2a) quand b = 0.
  const re = roundSig(-b / (2 * a)) + 0;
  const im = roundSig(Math.sqrt(-disc) / (2 * Math.abs(a)));
  return [cx(re, im), cx(re, -im)];
};

/** Racines d'un polynôme de degré 1 à 3 (coefficients du plus haut degré au constant). */
export const solvePolynomial = (coeffs) => {
  if (coeffs.length < 2 || coeffs.length > 4) throw syntaxError();
  if (coeffs[0] === 0) throw mathError();
  if (coeffs.length === 3) return solveQuadratic(coeffs[0], coeffs[1], coeffs[2]).map((r) => cx(roundSig(r.re), roundSig(r.im)));
  return polyRoots(coeffs).map((r) => cx(roundSig(r.re), roundSig(r.im)));
};

// ---------------------------------------------------------------- MATRIX / VECTOR

const sameSize = (A, B) => A.length === B.length && A.every((row, i) => row.length === B[i].length);
const requireSquare = (A) => {
  if (A.some((row) => row.length !== A.length)) throw dimensionError();
};

export const matrixOp = (op, A, B, scalar) => {
  switch (op) {
    case 'det': requireSquare(A); return detOf(A);
    case 'inv': requireSquare(A); return inverseOf(A);
    case 'T': return A[0].map((_, j) => A.map((row) => row[j]));
    case 'scale': return A.map((row) => row.map((v) => v * scalar));
    case '+':
    case '-': {
      if (!sameSize(A, B)) throw dimensionError();
      return A.map((row, i) => row.map((v, j) => (op === '+' ? v + B[i][j] : v - B[i][j])));
    }
    case '*': {
      if (A[0].length !== B.length) throw dimensionError();
      return A.map((row) => B[0].map((_, j) => row.reduce((acc, v, k) => acc + v * B[k][j], 0)));
    }
    default: throw syntaxError();
  }
};

export const vectorOp = (op, u, v, scalar) => {
  if (op === 'scale') return u.map((x) => x * scalar);
  if (op === 'norm') return Math.hypot(...u);
  if (u.length !== v.length) throw dimensionError();
  switch (op) {
    case '+': return u.map((x, i) => x + v[i]);
    case '-': return u.map((x, i) => x - v[i]);
    case 'dot': return u.reduce((acc, x, i) => acc + x * v[i], 0);
    case 'cross': {
      if (u.length !== 3) throw dimensionError();
      return [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
    }
    default: throw syntaxError();
  }
};

// ---------------------------------------------------------------- TABLE

export const MAX_TABLE_ROWS = 30;

/** Table de f(X) entre start et end (pas step). Renvoie [{x, y}] ; y = null si erreur mathématique. */
export const tableValues = (src, { start, end, step }, options = {}) => {
  if (!(step > 0) || !Number.isFinite(start) || !Number.isFinite(end)) throw mathError();
  const rows = Math.floor((end - start) / step + 1e-9) + 1;
  if (rows < 1 || rows > MAX_TABLE_ROWS) throw new CalcError('Range ERROR', 'dimension');
  const tree = parse(src);
  const env = normalizeEnv(options);
  const out = [];
  for (let k = 0; k < rows; k += 1) {
    const x = roundSig(start + k * step);
    let y;
    try {
      y = evalRealNode(tree, { ...env, vars: { ...env.vars, X: x } });
    } catch (e) {
      if (!(e instanceof CalcError)) throw e;
      y = null;
    }
    out.push({ x, y });
  }
  return out;
};

// ---------------------------------------------------------------- INEQ

/**
 * Résout p(x) OP 0 pour un polynôme de degré ≤ 2 (coefficients du plus haut degré au constant).
 * OP ∈ {'<', '<=', '>', '>='}. Retourne des intervalles {lo, hi, loInc, hiInc} (lo/hi = null : infini).
 */
export const solveInequality = (coeffs, op) => {
  const p = (x) => coeffs.reduce((acc, c) => acc * x + c, 0);
  const holds = (v) => {
    if (op === '<') return v < 0;
    if (op === '<=') return v <= 0;
    if (op === '>') return v > 0;
    if (op === '>=') return v >= 0;
    throw syntaxError();
  };
  let c = coeffs.slice();
  while (c.length > 1 && c[0] === 0) c = c.slice(1);
  if (c.length > 4) throw syntaxError();
  // Degré 1 : une racine. Degré 2 : formule. Degré 3 : racines de Durand–Kerner, seules les réelles comptent.
  const roots = c.length === 1 ? [] : c.length === 2 ? [-c[1] / c[0]] : c.length === 3 ? solveQuadratic(c[0], c[1], c[2]).filter((r) => r.im === 0).map((r) => r.re) : polyRoots(c).filter((r) => r.im === 0).map((r) => r.re);
  // clean : une racine calculée à 1e-17 près de 0 doit s'afficher 0.
  const crit = [...new Set(roots.map((r) => clean(roundSig(r))))].sort((a, b) => a - b);
  const bounds = [-Infinity, ...crit, Infinity];
  const intervals = [];
  for (let k = 0; k < bounds.length - 1; k += 1) {
    const lo = bounds[k];
    const hi = bounds[k + 1];
    const sample = lo === -Infinity && hi === Infinity ? 0 : lo === -Infinity ? hi - 1 : hi === Infinity ? lo + 1 : (lo + hi) / 2;
    if (holds(p(sample))) {
      intervals.push({ lo: lo === -Infinity ? null : lo, hi: hi === Infinity ? null : hi, loInc: false, hiInc: false });
    }
  }
  // Les racines sont incluses si l'inégalité est large et que p s'annule.
  if (op === '<=' || op === '>=') {
    crit.forEach((r) => {
      if (Math.abs(p(r)) < 1e-9) {
        if (!intervals.some((iv) => (iv.lo === null || iv.lo <= r) && (iv.hi === null || r <= iv.hi))) {
          intervals.push({ lo: r, hi: r, loInc: true, hiInc: true });
        } else {
          // Ferme les bords d'intervalles adjacents à la racine.
          intervals.forEach((iv) => {
            if (iv.hi === r) iv.hiInc = true;
            if (iv.lo === r) iv.loInc = true;
          });
        }
      }
    });
  }
  return intervals.sort((a, b) => (a.lo ?? -Infinity) - (b.lo ?? -Infinity));
};

// ---------------------------------------------------------------- VERIF

/** Vérifie que L(X) = R(X) pour une valeur de X (tolérance relative 1e-9). */
export const verify = (lhs, rhs, x, options = {}) => {
  const env = { ...normalizeEnv(options), vars: { ...(options.vars ?? {}), X: x } };
  const L = evalRealNode(parse(lhs), env);
  const R = evalRealNode(parse(rhs), env);
  const tol = 1e-9 * Math.max(1, Math.abs(L), Math.abs(R));
  return { lhs: L, rhs: R, ok: Math.abs(L - R) <= tol };
};

// ---------------------------------------------------------------- DIST

export const distribution = (kind, args) => {
  const [a, b, c] = args;
  switch (kind) {
    case 'NORM_PDF': return normalPdf(a, b, c);
    case 'NORM_CDF': return normalCdf(a, b, c);
    case 'NORM_INV': return normalInv(a, b, c);
    case 'NORM_CD_RANGE': {
      // P(lower ≤ X ≤ upper) pour une loi normale de moyenne μ et d'écart-type σ.
      if (!(args[3] > 0) || args[0] > args[1]) throw mathError();
      return normalCdf(args[1], args[2], args[3]) - normalCdf(args[0], args[2], args[3]);
    }
    case 'GEO_PD': {
      // P(X = x) : premier succès au x-ième essai, x ≥ 1 entier, probabilité p.
      if (!Number.isInteger(a) || a < 1 || !(b > 0 && b <= 1)) throw mathError();
      return b * (1 - b) ** (a - 1);
    }
    case 'GEO_CD': {
      if (!Number.isInteger(a) || a < 1 || !(b > 0 && b <= 1)) throw mathError();
      return 1 - (1 - b) ** a;
    }
    case 'BINOM_PD': {
      // P(X = x) avec n essais, probabilité p.
      if (!Number.isInteger(a) || a < 0 || !Number.isInteger(b) || b < 0 || b > a || !(c >= 0 && c <= 1)) throw mathError();
      return nCr(a, b) * c ** b * (1 - c) ** (a - b);
    }
    case 'BINOM_CD': {
      // P(X ≤ x) avec n = a essais, x = b, probabilité p = c.
      if (!Number.isInteger(a) || a < 0 || !Number.isInteger(b) || b < 0 || !(c >= 0 && c <= 1)) throw mathError();
      let sum = 0;
      for (let k = 0; k <= Math.min(b, a); k += 1) sum += nCr(a, k) * c ** k * (1 - c) ** (a - k);
      return sum;
    }
    case 'POISSON_PD': {
      if (!Number.isInteger(b) || b < 0 || !(a > 0)) throw mathError();
      return Math.exp(-a) * a ** b / factorial(b);
    }
    case 'POISSON_CD': {
      if (!Number.isInteger(b) || b < 0 || !(a > 0)) throw mathError();
      let sum = 0;
      for (let k = 0; k <= b; k += 1) sum += Math.exp(-a) * a ** k / factorial(k);
      return sum;
    }
    default: throw syntaxError();
  }
};

