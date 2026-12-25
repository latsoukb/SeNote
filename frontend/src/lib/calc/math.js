/**
 * Primitives mathématiques de la calculatrice scientifique (modèle fx-991ES PLUS, sans marque).
 * Tout est pur : aucune dépendance React, testable seul.
 */

export class CalcError extends Error {
  constructor(message, kind = 'math') {
    super(message);
    this.name = 'CalcError';
    this.kind = kind;
  }
}

export const mathError = (message = 'Math ERROR') => new CalcError(message, 'math');
export const syntaxError = (message = 'Syntax ERROR') => new CalcError(message, 'syntax');
export const dimensionError = (message = 'Dimension ERROR') => new CalcError(message, 'dimension');

export const UNITS = ['DEG', 'RAD', 'GRAD'];

export const toRadians = (x, unit = 'DEG') => {
  if (unit === 'DEG') return (x * Math.PI) / 180;
  if (unit === 'GRAD') return (x * Math.PI) / 200;
  return x;
};

export const fromRadians = (x, unit = 'DEG') => {
  if (unit === 'DEG') return (x * 180) / Math.PI;
  if (unit === 'GRAD') return (x * 200) / Math.PI;
  return x;
};

/** Nombre fini ou erreur mathématique. */
export const finite = (x) => {
  if (!Number.isFinite(x)) throw mathError();
  return x;
};

/** Nettoie les bruits d'arrondi (sin 180° ≈ 1e-16) sans toucher aux vraies petites valeurs. */
export const clean = (x) => (Math.abs(x) < 1e-13 ? 0 : x);

// ---------------------------------------------------------------- entiers

export const factorial = (n) => {
  if (!Number.isInteger(n) || n < 0 || n > 69) throw mathError();
  let r = 1;
  for (let i = 2; i <= n; i += 1) r *= i;
  return r;
};

const checkPermutation = (n, r) => {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) throw mathError();
};

export const nPr = (n, r) => {
  checkPermutation(n, r);
  let p = 1;
  for (let i = 0; i < r; i += 1) p *= n - i;
  return p;
};

export const nCr = (n, r) => {
  checkPermutation(n, r);
  const k = Math.min(r, n - r);
  let c = 1;
  for (let i = 1; i <= k; i += 1) c = (c * (n - k + i)) / i;
  return Math.round(c);
};

export const gcd = (a, b) => {
  if (!Number.isInteger(a) || !Number.isInteger(b)) throw mathError();
  let [x, y] = [Math.abs(a), Math.abs(b)];
  while (y) [x, y] = [y, x % y];
  return x;
};

export const lcm = (a, b) => (a === 0 || b === 0 ? 0 : finite(Math.abs(a / gcd(a, b)) * Math.abs(b)));

/** Décomposition en facteurs premiers : 360 → [[2,3],[3,2],[5,1]]. Entier de 2 à 9 999 999 999. */
export const primeFactors = (n) => {
  if (!Number.isInteger(n) || n < 1 || n > 9999999999) throw mathError();
  const out = [];
  let m = n;
  for (let p = 2; p * p <= m; p += p === 2 ? 1 : 2) {
    let k = 0;
    while (m % p === 0) {
      m /= p;
      k += 1;
    }
    if (k) out.push([p, k]);
  }
  if (m > 1 || out.length === 0) out.push([m, 1]);
  return out;
};

// ---------------------------------------------------------------- erreur et loi normale

/** erfc pour x > 0, fraction continue (précise dans la queue). */
const erfcTail = (x) => {
  let t = x;
  for (let k = 80; k >= 1; k -= 1) t = x + (k / 2) / t;
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * t);
};

export const erf = (x) => {
  if (x === 0) return 0;
  const ax = Math.abs(x);
  if (ax > 3) return Math.sign(x) * (1 - erfcTail(ax));
  // Série de Taylor : termes bornés (|x| ≤ 3), pas d'annulation dangereuse.
  let sum = 0;
  let term = x;
  for (let n = 0; n < 300; n += 1) {
    const contrib = term / (2 * n + 1);
    sum += contrib;
    if (Math.abs(contrib) < 1e-18) break;
    term *= (-x * x) / (n + 1);
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
};

/** Φ(z) de la loi normale centrée réduite. */
export const stdNormalCdf = (z) => {
  if (z < -3) return 0.5 * erfcTail(-z / Math.SQRT2);
  if (z > 3) return 1 - 0.5 * erfcTail(z / Math.SQRT2);
  return 0.5 * (1 + erf(z / Math.SQRT2));
};

export const normalPdf = (x, mu = 0, sigma = 1) => {
  if (!(sigma > 0)) throw mathError();
  const z = (x - mu) / sigma;
  return Math.exp(-(z * z) / 2) / (sigma * Math.sqrt(2 * Math.PI));
};

export const normalCdf = (x, mu = 0, sigma = 1) => {
  if (!(sigma > 0)) throw mathError();
  return stdNormalCdf((x - mu) / sigma);
};

/** Quantile : inverse de Φ par dichotomie (p dans ]0 ; 1[). */
export const normalInv = (p, mu = 0, sigma = 1) => {
  if (!(p > 0 && p < 1) || !(sigma > 0)) throw mathError();
  let lo = -40;
  let hi = 40;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (stdNormalCdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return mu + sigma * ((lo + hi) / 2);
};

// ---------------------------------------------------------------- complexes

export const cx = (re, im = 0) => ({ re, im });
export const cadd = (a, b) => cx(a.re + b.re, a.im + b.im);
export const csub = (a, b) => cx(a.re - b.re, a.im - b.im);
export const cmul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export const cabs = (a) => Math.hypot(a.re, a.im);
export const carg = (a) => Math.atan2(a.im, a.re);
export const cconj = (a) => cx(a.re, -a.im);
export const cdiv = (a, b) => {
  const d = b.re * b.re + b.im * b.im;
  if (d === 0) throw mathError();
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
export const cexp = (a) => {
  const m = Math.exp(a.re);
  return cx(m * Math.cos(a.im), m * Math.sin(a.im));
};
export const clog = (a) => {
  if (a.re === 0 && a.im === 0) throw mathError();
  return cx(Math.log(cabs(a)), carg(a));
};
export const cpow = (a, b) => {
  // Puissance entière par multiplications exactes, sinon exp(b ln a).
  if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 1000) {
    let r = cx(1, 0);
    const base = b.re < 0 ? cdiv(cx(1, 0), a) : a;
    for (let i = 0; i < Math.abs(b.re); i += 1) r = cmul(r, base);
    return r;
  }
  if (a.re === 0 && a.im === 0) {
    if (b.re === 0 && b.im === 0) return cx(1, 0);
    throw mathError();
  }
  return cexp(cmul(b, clog(a)));
};
export const csqrt = (a) => {
  const m = cabs(a);
  const re = Math.sqrt((m + a.re) / 2);
  const im = Math.sign(a.im || 1) * Math.sqrt(Math.max(0, (m - a.re) / 2));
  return cx(re, im);
};

// ---------------------------------------------------------------- algèbre

/** Racines complexes d'un polynôme à coefficients réels, du terme de plus haut degré au constant (Durand–Kerner). */
export const polyRoots = (coeffs) => {
  const c = coeffs.slice();
  while (c.length > 1 && c[0] === 0) c.shift();
  const n = c.length - 1;
  if (n < 1) return [];
  const a = c.map((v) => v / c[0]);
  const evalP = (z) => a.reduce((acc, k) => cadd(cmul(acc, z), cx(k)), cx(0));
  let roots = Array.from({ length: n }, (_, i) => cpow(cx(0.4, 0.9), cx(i)));
  for (let it = 0; it < 2000; it += 1) {
    let maxStep = 0;
    const next = roots.map((r, i) => {
      let den = cx(1);
      roots.forEach((s, j) => {
        if (j !== i) den = cmul(den, csub(r, s));
      });
      const step = cdiv(evalP(r), den);
      maxStep = Math.max(maxStep, cabs(step));
      return csub(r, step);
    });
    roots = next;
    if (maxStep < 1e-15) break;
  }
  return roots.map((r) => (Math.abs(r.im) < 1e-10 * Math.max(1, Math.abs(r.re)) ? cx(r.re, 0) : r));
};

/** Résout un système linéaire carré A·x = b (pivot partiel). Lève une erreur si singulier. */
export const solveLinear = (A, b) => {
  const n = A.length;
  if (b.length !== n || A.some((row) => row.length !== n)) throw dimensionError();
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    if (Math.abs(M[pivot][col]) < 1e-12) throw mathError();
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= n; k += 1) M[r][k] -= f * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
};

export const det = (A) => {
  const n = A.length;
  if (A.some((row) => row.length !== n)) throw dimensionError();
  const M = A.map((row) => row.slice());
  let d = 1;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    if (M[pivot][col] === 0) return 0;
    if (pivot !== col) {
      [M[col], M[pivot]] = [M[pivot], M[col]];
      d = -d;
    }
    d *= M[col][col];
    for (let r = col + 1; r < n; r += 1) {
      const f = M[r][col] / M[col][col];
      for (let k = col; k < n; k += 1) M[r][k] -= f * M[col][k];
    }
  }
  return d;
};

export const inverse = (A) => {
  const n = A.length;
  if (A.some((row) => row.length !== n)) throw dimensionError();
  const cols = Array.from({ length: n }, (_, j) => solveLinear(A, Array.from({ length: n }, (__, i) => (i === j ? 1 : 0))));
  // cols[j] est la colonne j de l'inverse.
  return Array.from({ length: n }, (_, i) => cols.map((col) => col[i]));
};

// ---------------------------------------------------------------- affichage

const trimZeros = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

/**
 * Affichage d'un réel.
 * norm : jusqu'à 10 chiffres significatifs, notation scientifique hors de [1e-9 ; 1e10[ (réglage Norm 1).
 * fix n : n décimales. sci n : n chiffres significatifs en notation scientifique.
 */
/**
 * Gamma : Γ(x) = Γ(x+n)/(x(x+1)…(x+n−1)) pour décaler x au-dessus de 15,
 * puis série de Stirling (termes jusqu'à 1/x⁹, erreur relative < 1e-13 à ce seuil).
 * Pour x < 1/2, formule des compléments : Γ(x)Γ(1−x) = π/sin(πx).
 */
export const gamma = (x) => {
  if (!Number.isFinite(x) || (Number.isInteger(x) && x <= 0)) throw mathError();
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  let shifted = x;
  let prod = 1;
  while (shifted < 15) {
    prod *= shifted;
    shifted += 1;
  }
  const lnG = (shifted - 0.5) * Math.log(shifted) - shifted + 0.5 * Math.log(2 * Math.PI)
    + 1 / (12 * shifted) - 1 / (360 * shifted ** 3) + 1 / (1260 * shifted ** 5)
    - 1 / (1680 * shifted ** 7) + 1 / (1188 * shifted ** 9);
  return finite(Math.exp(lnG) / prod);
};

/** Degrés, minutes, secondes : 1.5 → 1°30'0". Les secondes sont arrondies au millionième de seconde. */
export const toDms = (x) => {
  const sign = x < 0 ? '−' : '';
  const total = Math.round(Math.abs(x) * 3600 * 1e6) / 1e6;
  const d = Math.floor(total / 3600);
  const rem = total - d * 3600;
  const m = Math.floor(rem / 60);
  const sec = Math.round((rem - m * 60) * 1e6) / 1e6;
  return `${sign}${d}°${m}'${trimZeros(sec.toFixed(6))}"`;
};

/** Notation ingénieur : exposant multiple de 3, mantisse à `digits` chiffres significatifs. */
export const formatEng = (x, digits = 3) => {
  const e = Math.floor(Math.log10(Math.abs(x)));
  const eng = Math.floor(e / 3) * 3;
  const mant = Number((x / 10 ** eng).toPrecision(digits));
  return `${mant}E${eng}`;
};

export const formatNumber = (x, { mode = 'norm', digits = 10, small = 1e-9 } = {}) => {
  if (!Number.isFinite(x)) throw mathError();
  if (x === 0) return mode === 'dms' ? '0°0\'0"' : '0';
  if (mode === 'dms') return toDms(x);
  if (mode === 'eng') return formatEng(x, digits);
  if (mode === 'fix') {
    const s = x.toFixed(digits);
    return /^-?0\.?0*$/.test(s) ? '0' : s;
  }
  if (mode === 'sci') {
    const [m, e] = x.toExponential(Math.max(0, digits - 1)).split('e');
    return `${trimZeros(m)}E${Number(e)}`;
  }
  const abs = Math.abs(x);
  if (abs >= 1e10 || abs < small) {
    const [m, e] = x.toExponential(9).split('e');
    return `${trimZeros(m)}E${Number(e)}`;
  }
  const exp = Math.floor(Math.log10(abs));
  const decimals = Math.max(0, 9 - exp);
  return trimZeros(x.toFixed(Math.min(decimals, 100)));
};
