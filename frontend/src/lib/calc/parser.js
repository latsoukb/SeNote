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
]);
export const CONSTANTS = new Set(['pi', 'e', 'i']);
export const VARIABLES = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'M', 'X', 'Y', 'ans']);
const INFIX_NAMES = new Set(['nPr', 'nCr']);
/** Mots reconnus d'un bloc de lettres, du plus long au plus court. */
const WORDS = [...FUNCTIONS, ...CONSTANTS, ...INFIX_NAMES, 'ans', 'Ran#']
  .sort((a, b) => b.length - a.length);
const SIMPLE_OPS = { '+': '+', '-': '-', '*': '*', '×': '*', '/': '/', '÷': '/', '^': '^', '(': '(', ')': ')', ',': ',', '!': '!', '°': '°', "'": "'", '"': '"', '²': 'sq', '³': 'cube', '√': 'sqrt', '∛': 'cbrt' };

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
 *  {t:'post',op,a} {t:'call',name,args} {t:'dms',d,m,s}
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
    if (k.t === 'id') return k.v !== undefined && !INFIX_NAMES.has(k.v);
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
    return power();
  };

  const power = () => {
    const base = postfix();
    if (eatOp('^')) return { t: 'bin', op: '^', a: base, b: unary() };
    return base;
  };

  const postfix = () => {
    let a = primary();
    for (;;) {
      if (peek()?.t === 'id' && INFIX_NAMES.has(peek().v)) {
        const op = peek().v;
        p += 1;
        a = { t: 'bin', op, a, b: primary() };
      } else if (eatOp('!')) a = { t: 'post', op: '!', a };
      else if (eatOp('sq')) a = { t: 'post', op: 'sq', a };
      else if (eatOp('cube')) a = { t: 'post', op: 'cube', a };
      else if (eatOp('inv')) a = { t: 'post', op: 'inv', a };
      else if (eatOp('°')) a = dmsTail(a);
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
      if (eatOp("'")) {
        m = mins;
        if (peek()?.t === 'num') {
          s = peek().v;
          p += 1;
        }
        eatOp('"');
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
      if (VARIABLES.has(k.v)) return { t: 'var', name: k.v };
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
