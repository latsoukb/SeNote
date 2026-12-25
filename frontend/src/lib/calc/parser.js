/**
 * Analyseur d'expressions (mode COMP et autres modes à expression).
 * Priorités à la manière des calculatrices scientifiques :
 *  - 2^-1 et -2^2 = -(2^2) ;
 *  - multiplication implicite : 2π, 3(4), 2sin30 ;
 *  - 1÷2π = 1÷(2π) : le diviseur absorbe la multiplication implicite qui suit ;
 *  - nPr et nCr sont infixes ; ! ² ³ ⁻¹ ° sont postfixes.
 */
import { syntaxError } from './math';

export const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'ln', 'log', 'exp', 'sqrt', 'cbrt', 'abs', 'int', 'frac', 'Pol',
  'arg', 'conj', 'Re', 'Im', 'Gamma', 'Rec',
  'Ten', 'Integ', 'Deriv', 'Sigma', 'Prodt', 'Intg', 'Rnd', 'RanInt', 'GCD', 'LCM',
  'det', 'Trn', 'S_P', 'S_Q', 'S_R', 'S_pdf', 'S_inv',
]);
export const CONSTANTS = new Set(['pi', 'e', 'i']);
export const VARIABLES = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'M', 'X', 'Y', 'ans', 'pre']);
/** Matrices, vecteurs, et variables statistiques calculées à partir des données. */
export const OBJECTS = new Set(['MatA', 'MatB', 'MatC', 'MatAns', 'VctA', 'VctB', 'VctC', 'VctAns']);
export const STAT_VARS = new Set([
  'S_n', 'S_sumx', 'S_sumx2', 'S_sumy', 'S_sumy2', 'S_sumxy', 'S_sumx3', 'S_sumx2y', 'S_sumx4',
  'S_meanx', 'S_sigx', 'S_sx', 'S_meany', 'S_sigy', 'S_sy', 'S_minx', 'S_maxx', 'S_miny', 'S_maxy',
  'S_q1', 'S_med', 'S_q3', 'S_A', 'S_B', 'S_C', 'S_r',
]);
const numbered = (prefix) => Array.from({ length: 40 }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);
const CONST_WORDS = new Set(numbered('Cst'));
/** Mots placés après leur opérande : estimations x̂ et ŷ, variable normalisée ►t, conversions d'unités. */
const POSTFIX_WORDS = new Set(['S_xh', 'S_xh1', 'S_xh2', 'S_yh', 'S_t', ...numbered('Cnv')]);
const INFIX_NAMES = new Set(['nPr', 'nCr']);
/** Mots reconnus d'un bloc de lettres, du plus long au plus court. */
const WORDS = [...FUNCTIONS, ...CONSTANTS, ...INFIX_NAMES, ...OBJECTS, ...STAT_VARS, ...CONST_WORDS, ...POSTFIX_WORDS, 'ans', 'pre', 'Ran#']
  .sort((a, b) => b.length - a.length);
const SIMPLE_OPS = { '+': '+', '-': '-', '*': '*', '×': '*', '/': '/', '÷': '/', '^': '^', '(': '(', ')': ')', ',': ',', '!': '!', '°': '°', "'": "'", '"': '"', '²': 'sq', '³': 'cube', '√': 'sqrt', '∛': 'cbrt',
  '−': '-', '%': '%', '⌟': 'frac', '∠': 'angle', '•': 'dot', '⎷': 'root', '⏨': 'e10', '⇑': 'sup', 'ᵒ': 'udeg', 'ʳ': 'urad', 'ᵍ': 'ugrad' };
const POST_OPS = { '!': '!', sq: 'sq', cube: 'cube', inv: 'inv', '%': '%', udeg: 'udeg', urad: 'urad', ugrad: 'ugrad' };

/** Développement périodique : 0.1[6] = 0,1666… = (16 − 1) / 90. */
const recurring = (int, dec, period) => {
  const den = 10 ** dec.length * (10 ** period.length - 1);
  return Number(int || 0) + (Number(dec + period) - Number(dec || 0)) / den;
};

/** Découpe la saisie en jetons {t:'num'|'id'|'op', v}. Le « ⁻¹ » est reconnu comme un seul jetón. */
export const tokenize = (src) => {
  const s = String(src).replace(/\s+/g, '');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (s.startsWith('⁻¹', i)) {
      out.push({ t: 'op', v: 'inv' });
      i += 2;
    } else if (/[0-9.]/.test(ch)) {
      const rec = /^(\d*)\.(\d*)\[(\d+)\]?/.exec(s.slice(i));
      if (rec) {
        out.push({ t: 'num', v: recurring(rec[1], rec[2], rec[3]) });
        i += rec[0].length;
        continue;
      }
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) throw syntaxError();
      out.push({ t: 'num', v: Number(m[1]) });
      i += m[1].length;
    } else if (/[A-Za-z]/.test(ch)) {
      // Plus long nom connu en tête (sinh, nPr, Ran#…), sinon une seule lettre : « Asin30 » = A·sin30.
      const rest = s.slice(i);
      const known = WORDS.find((w) => rest.startsWith(w));
      const word = known ?? ch;
      out.push({ t: 'id', v: word === 'Ran#' ? 'ran' : word });
      i += word.length;
    } else if (ch === 'π') {
      out.push({ t: 'id', v: 'pi' });
      i += 1;
    } else if (ch in SIMPLE_OPS) {
      out.push({ t: 'op', v: SIMPLE_OPS[ch] });
      i += 1;
    } else {
      throw syntaxError();
    }
  }
  return out;
};

/**
 * Construit l'arbre syntaxique. Nœuds :
 *  {t:'num',v} {t:'const',name} {t:'var',name} {t:'ran'} {t:'neg',a} {t:'bin',op,a,b}
 *  {t:'post',op,a} {t:'call',name,args} {t:'dms',d,m,s} {t:'mixed',a,b,c} {t:'obj',name} {t:'cst',k}
 */
export const parse = (src) => {
  const toks = tokenize(src);
  if (toks.length === 0) throw syntaxError();
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek()?.t === 'op' && peek().v === v;
  const eatOp = (v) => {
    if (isOp(v)) {
      p += 1;
      return true;
    }
    return false;
  };
  const expect = (v) => {
    if (!eatOp(v)) throw syntaxError();
  };

  const startsPrimary = () => {
    const k = peek();
    if (!k) return false;
    if (k.t === 'num') return true;
    if (k.t === 'id') return k.v !== undefined && !INFIX_NAMES.has(k.v) && !POSTFIX_WORDS.has(k.v);
    return k.t === 'op' && (k.v === '(' || k.v === 'sqrt' || k.v === 'cbrt');
  };

  const expr = () => {
    let a = term();
    for (;;) {
      if (eatOp('+')) a = { t: 'bin', op: '+', a, b: term() };
      else if (eatOp('-')) a = { t: 'bin', op: '-', a, b: term() };
      else return a;
    }
  };

  const term = () => {
    let a = unary();
    for (;;) {
      if (eatOp('*')) {
        a = { t: 'bin', op: '*', a, b: unary() };
      } else if (eatOp('/')) {
        // Le diviseur absorbe la multiplication implicite : 1/2π = 1/(2π).
        let b = unary();
        while (startsPrimary()) b = { t: 'bin', op: '*', a: b, b: unary() };
        a = { t: 'bin', op: '/', a, b };
      } else if (startsPrimary()) {
        a = { t: 'bin', op: '*', a, b: unary() };
      } else {
        return a;
      }
    }
  };

  const unary = () => {
    if (eatOp('-')) return { t: 'neg', a: unary() };
    if (eatOp('+')) return unary();
    return angle();
  };

  /** Forme polaire r∠θ (mode complexe). */
  const angle = () => {
    const a = fraction();
    if (eatOp('angle')) return { t: 'bin', op: 'angle', a, b: signedPower() };
    if (eatOp('dot')) return { t: 'bin', op: 'dot', a, b: fraction() };
    return a;
  };

  /** Fraction saisie en ligne : a⌟b, ou nombre mixte a⌟b⌟c. Les puissances passent avant. */
  const fraction = () => {
    const a = power();
    if (!eatOp('frac')) return a;
    const b = signedPower();
    if (!eatOp('frac')) return { t: 'bin', op: '/', a, b };
    return { t: 'mixed', a, b, c: signedPower() };
  };

  const signedPower = () => {
    if (eatOp('-')) return { t: 'neg', a: signedPower() };
    if (eatOp('+')) return signedPower();
    return power();
  };

  const power = () => {
    const base = postfix();
    if (eatOp('^')) return { t: 'bin', op: '^', a: base, b: signedPower() };
    if (eatOp('root')) return { t: 'bin', op: 'root', a: base, b: power() };
    return base;
  };

  const postfix = () => {
    let a = primary();
    for (;;) {
      if (peek()?.t === 'id' && INFIX_NAMES.has(peek().v)) {
        const op = peek().v;
        p += 1;
        a = { t: 'bin', op, a, b: primary() };
      } else if (peek()?.t === 'id' && POSTFIX_WORDS.has(peek().v)) {
        a = { t: 'post', op: peek().v, a };
        p += 1;
      } else if (peek()?.t === 'op' && peek().v in POST_OPS) {
        a = { t: 'post', op: peek().v, a };
        p += 1;
      } else if (eatOp('e10')) {
        const sign = eatOp('-') ? -1 : (eatOp('+'), 1);
        const k = peek();
        if (k?.t !== 'num') throw syntaxError();
        p += 1;
        // Nombre littéral : lu d'un seul bloc, sans erreur d'arrondi (1.5⏨-3 = 0.0015).
        a = a.t === 'num' ? { t: 'num', v: Number(`${a.v}e${sign * k.v}`) } : { t: 'bin', op: '*', a, b: { t: 'num', v: 10 ** (sign * k.v) } };
      } else if (eatOp('sup')) {
        // Exposant écrit en hauteur : il porte sur ce qui précède, puis la lecture continue ((2³)² = 64).
        expect('(');
        a = { t: 'bin', op: '^', a, b: expr() };
        expect(')');
      } else if (eatOp('°')) a = dmsTail(a);
      else return a;
    }
  };

  /** Après « ° » : minutes et secondes optionnelles (1°30'0"). */
  const dmsTail = (d) => {
    let m = null;
    let s = null;
    if (peek()?.t === 'num') {
      const mins = peek().v;
      const save = p;
      p += 1;
      // La touche ° ' " insère toujours « ° » : 2°30°15° se lit comme 2°30'15".
      if (eatOp("'") || eatOp('°')) {
        m = mins;
        if (peek()?.t === 'num') {
          s = peek().v;
          p += 1;
          if (!eatOp('"')) eatOp('°');
        }
      } else {
        p = save;
      }
    }
    if (m === null) return { t: 'post', op: '°', a: d };
    return { t: 'dms', d, m, s: s ?? 0 };
  };

  const argList = () => {
    expect('(');
    const args = [expr()];
    while (eatOp(',')) args.push(expr());
    expect(')');
    return args;
  };

  const primary = () => {
    const k = peek();
    if (!k) throw syntaxError();
    if (k.t === 'num') {
      p += 1;
      return { t: 'num', v: k.v };
    }
    if (k.t === 'op' && k.v === '(') {
      p += 1;
      const inner = expr();
      expect(')');
      return inner;
    }
    if (k.t === 'op' && (k.v === 'sqrt' || k.v === 'cbrt')) {
      p += 1;
      return { t: 'call', name: k.v, args: [power()] };
    }
    if (k.t === 'id') {
      p += 1;
      if (k.v === 'ran') return { t: 'ran' };
      if (CONSTANTS.has(k.v)) return { t: 'const', name: k.v };
      if (VARIABLES.has(k.v) || STAT_VARS.has(k.v)) return { t: 'var', name: k.v };
      if (OBJECTS.has(k.v)) return { t: 'obj', name: k.v };
      if (CONST_WORDS.has(k.v)) return { t: 'cst', k: Number(k.v.slice(3)) };
      if (FUNCTIONS.has(k.v)) {
        if (isOp('(')) return { t: 'call', name: k.v, args: argList() };
        // Fonction sans parenthèses : « sin 30 » ; la puissance suit la fonction.
        return { t: 'call', name: k.v, args: [power()] };
      }
    }
    throw syntaxError();
  };

  const tree = expr();
  if (p !== toks.length) throw syntaxError();
  return tree;
};
