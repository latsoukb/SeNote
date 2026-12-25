/**
 * Évaluation des arbres produits par parser.js : version réelle (COMP) et complexe (CMPLX).
 * env = { unit: 'DEG'|'RAD'|'GRAD', vars: {A:…, ans:…}, random: () => [0;1[ }
 */
import { parse, STAT_VARS } from './parser';
import { CONSTANTS_LIST, convert } from './tables';
import {
  UNITS,
  cabs,
  carg,
  cconj,
  cadd,
  cdiv,
  cexp,
  clog,
  cmul,
  cpow,
  csqrt,
  csub,
  cx,
  clean,
  factorial,
  fromRadians,
  mathError,
  nCr,
  nPr,
  finite,
  formatNumber,
  gcd,
  lcm,
  normalPdf,
  normalInv,
  stdNormalCdf,
  gamma,
  syntaxError,
  toRadians,
} from './math';

export const normalizeEnv = (env = {}) => {
  const unit = env.unit ?? 'DEG';
  if (!UNITS.includes(unit)) throw syntaxError();
  return {
    unit,
    vars: env.vars ?? {},
    random: env.random ?? Math.random,
    // Rnd( arrondit selon le réglage d'affichage ; stat donne les régressions et la moyenne des données.
    format: env.format ?? { mode: 'norm', digits: 10 },
    stat: env.stat ?? null,
  };
};

/** Arrondi à 15 chiffres significatifs : efface le bruit de flottant (sin 30 = 0,5) sans toucher aux radians. */
export const roundSig = (x) => (x === 0 || !Number.isFinite(x) ? x : Number(x.toPrecision(15)));

/** Quart de tour entier (0..3) si l'angle tombe exactement sur un multiple de 90° (ou 100 gon). */
const quarterTurn = (x, unit) => {
  if (unit === 'RAD') return null;
  const q = unit === 'DEG' ? 90 : 100;
  const k = x / q;
  return Number.isInteger(k) ? ((k % 4) + 4) % 4 : null;
};

const SIN_Q = [0, 1, 0, -1];
const COS_Q = [1, 0, -1, 0];

export const sinOf = (x, unit) => {
  const k = quarterTurn(x, unit);
  if (k !== null) return SIN_Q[k];
  return roundSig(clean(Math.sin(toRadians(x, unit))));
};

export const cosOf = (x, unit) => {
  const k = quarterTurn(x, unit);
  if (k !== null) return COS_Q[k];
  return roundSig(clean(Math.cos(toRadians(x, unit))));
};

export const tanOf = (x, unit) => {
  const k = quarterTurn(x, unit);
  if (k !== null) {
    if (k % 2 === 1) throw mathError();
    return 0;
  }
  return roundSig(clean(Math.tan(toRadians(x, unit))));
};

const asinOf = (x, unit) => {
  if (x < -1 || x > 1) throw mathError();
  return roundSig(fromRadians(Math.asin(x), unit));
};

const acosOf = (x, unit) => {
  if (x < -1 || x > 1) throw mathError();
  return roundSig(fromRadians(Math.acos(x), unit));
};

const atanOf = (x, unit) => roundSig(fromRadians(Math.atan(x), unit));

const realRoot = (x, n) => {
  if (x < 0) return -Math.pow(-x, 1 / n);
  return Math.pow(x, 1 / n);
};

/** Fonctions à un argument (mode réel). */
const REAL_FN = {
  sin: (x, u) => sinOf(x, u),
  cos: (x, u) => cosOf(x, u),
  tan: (x, u) => tanOf(x, u),
  asin: (x, u) => asinOf(x, u),
  acos: (x, u) => acosOf(x, u),
  atan: (x, u) => atanOf(x, u),
  sinh: (x) => Math.sinh(x),
  cosh: (x) => Math.cosh(x),
  tanh: (x) => Math.tanh(x),
  asinh: (x) => Math.asinh(x),
  acosh: (x) => {
    if (x < 1) throw mathError();
    return Math.acosh(x);
  },
  atanh: (x) => {
    if (x <= -1 || x >= 1) throw mathError();
    return Math.atanh(x);
  },
  ln: (x) => {
    if (x <= 0) throw mathError();
    return Math.log(x);
  },
  log: (x) => {
    if (x <= 0) throw mathError();
    return Math.log10(x);
  },
  exp: (x) => Math.exp(x),
  sqrt: (x) => {
    if (x < 0) throw mathError();
    return Math.sqrt(x);
  },
  cbrt: (x) => realRoot(x, 3),
  abs: (x) => Math.abs(x),
  int: (x) => Math.trunc(x),
  frac: (x) => x - Math.trunc(x),
  arg: (x, u) => (x >= 0 ? 0 : fromRadians(Math.PI, u)),
  conj: (x) => x,
  Gamma: (x) => gamma(x),
  Ten: (x) => finite(10 ** x),
  Intg: (x) => Math.floor(x),
  S_P: (x) => stdNormalCdf(x),
  S_Q: (x) => Math.abs(stdNormalCdf(x) - 0.5),
  S_R: (x) => 1 - stdNormalCdf(x),
};

/** Fonctions dont le premier argument est une expression en X, évaluée plusieurs fois. */
const GK_X = [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440, 0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0];
const GK_K = [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919, 0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828];
const GK_G = [0, 0.129484966168869693, 0, 0.279705391489276668, 0, 0.381830050505118945, 0, 0.417959183673469388];

const integrate = (f, a, b) => {
  const panel = (lo, hi) => {
    const mid = (lo + hi) / 2;
    const half = (hi - lo) / 2;
    let k = 0;
    let g = 0;
    GK_X.forEach((x, i) => {
      const v = x === 0 ? f(mid) : f(mid - half * x) + f(mid + half * x);
      k += GK_K[i] * v;
      g += GK_G[i] * v;
    });
    return { lo, hi, k: k * half, err: Math.abs(k - g) * Math.abs(half) };
  };
  // On redécoupe toujours l'intervalle le moins précis.
  let parts = [panel(a, b)];
  for (let n = 0; n < 400; n += 1) {
    const total = parts.reduce((s, q) => s + q.k, 0);
    const err = parts.reduce((s, q) => s + q.err, 0);
    if (err <= 1e-13 * Math.max(1e-3, Math.abs(total))) break;
    const worst = parts.reduce((w, q) => (q.err > w.err ? q : w));
    const mid = (worst.lo + worst.hi) / 2;
    if (mid === worst.lo || mid === worst.hi) break;
    parts = [...parts.filter((q) => q !== worst), panel(worst.lo, mid), panel(mid, worst.hi)];
  }
  const total = parts.reduce((s, q) => s + q.k, 0);
  // Une intégrale divergente garde une erreur grande devant sa valeur.
  if (parts.reduce((s, q) => s + q.err, 0) > 1e-4 * Math.max(1, Math.abs(total))) throw mathError();
  return finite(clean(Number(total.toPrecision(12))));
};

/** Dérivée par différences centrées extrapolées (Ridders). */
const derive = (f, x) => {
  let h = 0.1 * Math.max(1, Math.abs(x));
  const T = [[]];
  let best = NaN;
  let err = Infinity;
  for (let i = 0; i < 12; i += 1) {
    let v;
    try {
      v = (f(x + h) - f(x - h)) / (2 * h);
    } catch (e) {
      // Pas trop grand : x − h sort du domaine (ln, √) ; on recommence plus près.
      h /= 2;
      T.length = 0;
      continue;
    }
    const row = [v];
    const prev = T[T.length - 1];
    if (prev?.length) {
      let fac = 4;
      for (let j = 0; j < prev.length; j += 1) {
        row.push((row[j] * fac - prev[j]) / (fac - 1));
        fac *= 4;
        const e = Math.max(Math.abs(row[j + 1] - row[j]), Math.abs(row[j + 1] - prev[j]));
        if (e <= err) {
          err = e;
          best = row[j + 1];
        }
      }
    }
    T.push(row);
    h /= 2;
  }
  if (!Number.isFinite(best)) throw mathError();
  return clean(Number(best.toPrecision(10)));
};

const accumulate = (f, a, b, start, step) => {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a > b || b - a > 100000) throw mathError();
  let acc = start;
  for (let k = a; k <= b; k += 1) acc = finite(step(acc, f(k)));
  return acc;
};

const LAZY_FN = {
  Integ: (f, [a, b]) => integrate(f, a, b),
  Deriv: (f, [x]) => derive(f, x),
  Sigma: (f, [a, b]) => accumulate(f, a, b, 0, (s, v) => s + v),
  Prodt: (f, [a, b]) => accumulate(f, a, b, 1, (s, v) => s * v),
};

/** Fonctions à plusieurs arguments, ou qui dépendent des réglages ou des données. */
const MULTI_FN = {
  GCD: ([a, b]) => gcd(a, b),
  LCM: ([a, b]) => lcm(a, b),
  RanInt: ([a, b], env) => {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a >= b) throw mathError();
    return a + Math.floor(env.random() * (b - a + 1));
  },
  Rnd: ([x], env) => roundToFormat(x, env.format),
  S_pdf: ([x], env) => normalPdf(x, need(env, 'S_meanx'), need(env, 'S_sigx')),
  S_inv: ([x], env) => normalInv(x, need(env, 'S_meanx'), need(env, 'S_sigx')),
};
const ARITY = { Integ: 3, Deriv: 2, Sigma: 3, Prodt: 3, GCD: 2, LCM: 2, RanInt: 2, Pol: 2, Rec: 2 };

const need = (env, name) => {
  if (typeof env.vars[name] !== 'number') throw mathError();
  return env.vars[name];
};

const roundToFormat = (x, format) => {
  if (format.mode === 'fix') return Number(x.toFixed(format.digits));
  if (format.mode === 'sci') return Number(x.toPrecision(Math.max(1, format.digits)));
  return Number(formatNumber(x, { mode: 'norm', digits: 10 }).replace('E', 'e'));
};

const applyPost = (op, x, env) => {
  if (op.startsWith('Cnv')) return finite(roundSig(convert(Number(op.slice(3)), x)));
  switch (op) {
    case '%': return x / 100;
    case 'udeg': return roundSig(fromRadians(toRadians(x, 'DEG'), env.unit));
    case 'urad': return roundSig(fromRadians(x, env.unit));
    case 'ugrad': return roundSig(fromRadians(toRadians(x, 'GRAD'), env.unit));
    case 'S_t': return (x - need(env, 'S_meanx')) / need(env, 'S_sigx');
    case 'S_xh':
    case 'S_xh1':
    case 'S_xh2':
    case 'S_yh':
      if (!env.stat) throw mathError();
      return finite(roundSig(env.stat.estimate(op, x)));
    case '!': return factorial(x);
    case 'sq': return finite(x * x);
    case 'cube': return finite(x * x * x);
    case 'inv': {
      if (x === 0) throw mathError();
      return 1 / x;
    }
    case '°': return x;
    default: throw syntaxError();
  }
};

const applyBinReal = (op, a, b) => {
  switch (op) {
    case '+': return finite(a + b);
    case '-': return finite(a - b);
    case '*': return finite(a * b);
    case '/': {
      if (b === 0) throw mathError();
      return finite(a / b);
    }
    case '^': {
      if (a === 0 && b < 0) throw mathError();
      if (a < 0 && !Number.isInteger(b)) throw mathError();
      return finite(Math.pow(a, b));
    }
    case 'root': {
      if (a === 0) throw mathError();
      if (b < 0 && !(Number.isInteger(a) && Math.abs(a) % 2 === 1)) throw mathError();
      const r = realRoot(b, a);
      // 3ˣ√(64) doit donner 4, pas 3,9999999999999996.
      return finite(Number.isInteger(a) && Math.round(r) ** a === b ? Math.round(r) : r);
    }
    case 'nPr': return nPr(a, b);
    case 'nCr': return nCr(a, b);
    default: throw syntaxError();
  }
};

/** Évaluation réelle. Une valeur complexe n'est pas acceptée ici. */
export const evalRealNode = (node, env) => {
  const ev = (n) => evalRealNode(n, env);
  switch (node.t) {
    case 'num': return node.v;
    case 'neg': return -ev(node.a);
    case 'var':
      if (typeof env.vars[node.name] === 'number') return env.vars[node.name];
      if (STAT_VARS.has(node.name)) throw mathError();
      return 0;
    case 'cst': return CONSTANTS_LIST[node.k - 1].value;
    case 'mixed': {
      const whole = ev(node.a);
      const den = ev(node.c);
      if (den === 0) throw mathError();
      return finite(whole + (whole < 0 ? -1 : 1) * (ev(node.b) / den));
    }
    case 'const': {
      if (node.name === 'pi') return Math.PI;
      if (node.name === 'e') return Math.E;
      throw syntaxError();
    }
    case 'ran': return Math.round(env.random() * 1000) / 1000;
    case 'dms': {
      const sign = ev(node.d) < 0 ? -1 : 1;
      return sign * (Math.abs(ev(node.d)) + node.m / 60 + node.s / 3600);
    }
    case 'post': return applyPost(node.op, ev(node.a), env);
    case 'bin': return applyBinReal(node.op, ev(node.a), ev(node.b));
    case 'call': {
      const want = ARITY[node.name];
      if (want ? node.args.length !== want : node.args.length > (node.name === 'log' ? 2 : 1)) throw syntaxError();
      if (LAZY_FN[node.name]) {
        // ∫, d/dx, Σ et Π ne s'emboîtent pas (règle de l'appareil) : le temps de calcul exploserait.
        if (env.repeated) throw syntaxError();
        const f = (x) => evalRealNode(node.args[0], { ...env, repeated: true, vars: { ...env.vars, X: x } });
        return LAZY_FN[node.name](f, node.args.slice(1).map(ev));
      }
      if (MULTI_FN[node.name]) return MULTI_FN[node.name](node.args.map(ev), env);
      if (node.name === 'log' && node.args.length === 2) {
        // log(a, b) : logarithme de b en base a.
        const [base, x] = node.args.map(ev);
        if (base <= 0 || base === 1 || x <= 0) throw mathError();
        const r = Math.log(x) / Math.log(base);
        return Math.abs(r - Math.round(r)) < 1e-13 * Math.max(1, Math.abs(r)) ? Math.round(r) : r;
      }
      if (node.name === 'Pol') {
        const [x, y] = node.args.map(ev);
        return finite(Math.hypot(x, y));
      }
      if (node.name === 'Rec') {
        // Rec(r, θ) : abscisse x = r·cos θ (la deuxième sortie, y, est donnée par evaluateAll).
        const [r, t] = node.args.map(ev);
        return finite(r * cosOf(t, env.unit));
      }
      if (node.name === 'Re') return ev(node.args[0]);
      if (node.name === 'Im') return 0;
      const fn = REAL_FN[node.name];
      if (!fn) throw syntaxError();
      return fn(ev(node.args[0]), env.unit);
    }
    default: throw syntaxError();
  }
};

/** Évaluation complexe (mode CMPLX) : nombres {re, im}. */
const CPLX_FN = {
  sqrt: (z) => csqrt(z),
  cbrt: (z) => cpow(z, cx(1 / 3)),
  abs: (z) => cx(cabs(z)),
  arg: (z, env) => cx(fromRadians(carg(z), env.unit)),
  conj: (z) => cconj(z),
  Re: (z) => cx(z.re),
  Im: (z) => cx(z.im),
  exp: (z) => cexp(z),
  ln: (z) => clog(z),
  log: (z) => cmul(clog(z), cx(1 / Math.LN10)),
  sin: (z, env) => csin(z, env),
  cos: (z, env) => ccos(z, env),
  Ten: (z) => cpow(cx(10), z),
};

const toRad = (z, env) => cmul(z, cx(toRadians(1, env.unit)));
const csin = (z, env) => {
  const w = toRad(z, env);
  const iw = cx(-w.im, w.re);
  const a = cexp(iw);
  const b = cexp(cx(-iw.re, -iw.im));
  return cdiv(csub(a, b), cx(0, 2));
};
const ccos = (z, env) => {
  const w = toRad(z, env);
  const iw = cx(-w.im, w.re);
  const a = cexp(iw);
  const b = cexp(cx(-iw.re, -iw.im));
  return cdiv(cadd(a, b), cx(2, 0));
};

const realCx = (x) => cx(x, 0);

export const evalComplexNode = (node, env) => {
  const ev = (n) => evalComplexNode(n, env);
  switch (node.t) {
    case 'num': return realCx(node.v);
    case 'neg': {
      // « + 0 » : évite le zéro négatif, qui ferait choisir la mauvaise branche de ln(-1).
      const a = ev(node.a);
      return cx(-a.re + 0, -a.im + 0);
    }
    case 'var': {
      const v = env.vars[node.name];
      if (typeof v === 'number') return realCx(v);
      if (v && typeof v.re === 'number') return v;
      return cx(0, 0);
    }
    case 'const': {
      if (node.name === 'pi') return realCx(Math.PI);
      if (node.name === 'e') return realCx(Math.E);
      if (node.name === 'i') return cx(0, 1);
      throw syntaxError();
    }
    case 'post': {
      const a = ev(node.a);
      if (node.op === 'sq') return cmul(a, a);
      if (node.op === 'cube') return cmul(cmul(a, a), a);
      if (node.op === 'inv') return cdiv(cx(1, 0), a);
      if (node.op === '°') return a;
      if (node.op === '!') {
        if (a.im !== 0) throw mathError();
        return realCx(factorial(a.re));
      }
      if (a.im === 0) return realCx(applyPost(node.op, a.re, env));
      throw syntaxError();
    }
    case 'bin': {
      const a = ev(node.a);
      const b = ev(node.b);
      switch (node.op) {
        case '+': return cadd(a, b);
        case '-': return csub(a, b);
        case '*': return cmul(a, b);
        case '/': return cdiv(a, b);
        case '^': return cpow(a, b);
        case 'angle': {
          if (a.im !== 0 || b.im !== 0) throw mathError();
          return cx(a.re * cosOf(b.re, env.unit), a.re * sinOf(b.re, env.unit));
        }
        default:
          if (a.im === 0 && b.im === 0) return realCx(applyBinReal(node.op, a.re, b.re));
          throw syntaxError();
      }
    }
    case 'cst':
    case 'mixed': return realCx(evalRealNode(node, env));
    case 'call': {
      const fn = CPLX_FN[node.name];
      if (!fn || node.args.length !== 1) {
        // Fonction seulement réelle (tan, Rnd, PGCD…) : acceptée si ses arguments sont réels.
        if (!fn || node.name === 'log') return realCx(evalRealNode(node, env));
        throw syntaxError();
      }
      return fn(ev(node.args[0]), env);
    }
    case 'dms': return realCx(evalRealNode(node, env));
    case 'ran': return realCx(evalRealNode(node, env));
    default: throw syntaxError();
  }
};

/** Évalue une expression en mode COMP. Retourne un réel. */
export const evaluate = (src, options) => {
  const env = normalizeEnv(options);
  return evalRealNode(parse(src), env);
};

/** Évalue une expression en mode CMPLX. Retourne {re, im}. */
export const evaluateComplex = (src, options) => {
  const env = normalizeEnv(options);
  return evalComplexNode(parse(src), env);
};


/**
 * Sorties d'une expression : Pol(x, y) donne (r, θ) et Rec(r, θ) donne (x, y), comme sur l'écran.
 * Toute autre expression ne donne qu'une valeur.
 */
export const evaluateAll = (src, options) => {
  const env = normalizeEnv(options);
  const tree = parse(src);
  if (tree.t === 'call' && tree.name === 'Pol') {
    const [x, y] = tree.args.map((a) => evalRealNode(a, env));
    return [finite(Math.hypot(x, y)), roundSig(fromRadians(Math.atan2(y, x), env.unit))];
  }
  if (tree.t === 'call' && tree.name === 'Rec') {
    const [r, t] = tree.args.map((a) => evalRealNode(a, env));
    return [finite(r * cosOf(t, env.unit)), finite(r * sinOf(t, env.unit))];
  }
  return [evalRealNode(tree, env)];
};
