/** Expressions contenant des matrices { m: [[…]] } et des vecteurs { v: […] }. */
import { evalRealNode, normalizeEnv, roundSig } from './evaluate';
import { clean, dimensionError, syntaxError } from './math';
import { matrixOp, vectorOp } from './modes';
import { parse } from './parser';

const hasObject = (node) => {
  if (!node || typeof node !== 'object') return false;
  if (node.t === 'obj') return true;
  return [node.a, node.b, node.c, ...(node.args ?? [])].some(hasObject);
};

const isNum = (x) => typeof x === 'number';
const tidy = (x) => clean(roundSig(x));
const wrap = (x) => {
  if (isNum(x)) return tidy(x);
  return x.m ? { m: x.m.map((row) => row.map(tidy)) } : { v: x.v.map(tidy) };
};

const scale = (k, x) => (x.m ? { m: matrixOp('scale', x.m, null, k) } : { v: vectorOp('scale', x.v, null, k) });

const binary = (op, a, b) => {
  if (op === '*') {
    if (isNum(a) && isNum(b)) return a * b;
    if (isNum(a)) return scale(a, b);
    if (isNum(b)) return scale(b, a);
    if (a.m && b.m) return { m: matrixOp('*', a.m, b.m) };
    if (a.v && b.v) return { v: vectorOp('cross', [...a.v, 0].slice(0, 3), [...b.v, 0].slice(0, 3)) };
    throw dimensionError();
  }
  if (op === '/' && isNum(b) && b !== 0) return isNum(a) ? a / b : scale(1 / b, a);
  if (op === 'dot' && a.v && b.v) return vectorOp('dot', a.v, b.v);
  if (op === '+' || op === '-') {
    if (isNum(a) && isNum(b)) return op === '+' ? a + b : a - b;
    if (a.m && b.m) return { m: matrixOp(op, a.m, b.m) };
    if (a.v && b.v) return { v: vectorOp(op, a.v, b.v) };
  }
  throw syntaxError();
};

const evalNode = (node, env) => {
  if (!hasObject(node)) return evalRealNode(node, env);
  const ev = (n) => evalNode(n, env);
  switch (node.t) {
    case 'obj': {
      const x = env.objects[node.name];
      if (!x) throw dimensionError();
      return x;
    }
    case 'neg': return binary('*', -1, ev(node.a));
    case 'bin': return binary(node.op, ev(node.a), ev(node.b));
    case 'post': {
      const a = ev(node.a);
      if (isNum(a) && node.op === 'sq') return a * a;
      if (!a.m) throw syntaxError();
      if (node.op === 'inv') return { m: matrixOp('inv', a.m) };
      if (node.op === 'sq') return binary('*', a, a);
      if (node.op === 'cube') return binary('*', binary('*', a, a), a);
      throw syntaxError();
    }
    case 'call': {
      if (node.args.length !== 1) throw syntaxError();
      const a = ev(node.args[0]);
      if (node.name === 'det' && a.m) return matrixOp('det', a.m);
      if (node.name === 'Trn' && a.m) return { m: matrixOp('T', a.m) };
      if (node.name === 'abs' && a.v) return vectorOp('norm', a.v);
      // sin⁻¹((VctA•VctB)÷(Abs(VctA)Abs(VctB))) : l'argument est déjà un nombre.
      if (isNum(a)) return evalRealNode({ ...node, args: [{ t: 'num', v: a }] }, env);
      throw syntaxError();
    }
    default: throw syntaxError();
  }
};

export const evaluateObjects = (src, options) => wrap(evalNode(parse(src), { ...normalizeEnv(options), objects: options.objects ?? {} }));
