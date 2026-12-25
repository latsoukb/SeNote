/**
 * Évaluation des arbres produits par parser.js : version réelle (COMP) et complexe (CMPLX).
 * env = { unit: 'DEG'|'RAD'|'GRAD', vars: {A:…, ans:…}, random: () => [0;1[ }
 */
import { parse } from './parser';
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
};

const applyPost = (op, x) => {
  switch (op) {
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
    case 'var': return typeof env.vars[node.name] === 'number' ? env.vars[node.name] : 0;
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
    case 'post': return applyPost(node.op, ev(node.a));
    case 'bin': return applyBinReal(node.op, ev(node.a), ev(node.b));
    case 'call': {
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
        default: throw syntaxError();
      }
    }
    case 'call': {
      const fn = CPLX_FN[node.name];
      if (!fn) throw syntaxError();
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
