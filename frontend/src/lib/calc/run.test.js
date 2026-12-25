import { addDatum, runMode } from './run';
import { CalcError } from './math';

const S = { unit: 'DEG', format: { mode: 'norm', digits: 10 }, memory: {}, random: () => 0.5 };
const run = (mode, state = {}, settings = S) => runMode(mode, state, settings);

describe('runMode : COMP', () => {
  test('résultat et ans', () => {
    expect(run('COMP', { fields: { expr: 'sin30+1' } })).toEqual({ lines: ['1.5'], ans: 1.5 });
    expect(run('COMP', { fields: { expr: '1÷3' } }).lines).toEqual(['0.3333333333']);
  });

  test('utilise les variables mémoire et l’unité', () => {
    const r = run('COMP', { fields: { expr: 'sin(A)' } }, { ...S, unit: 'RAD', memory: { A: 0 } });
    expect(r.lines).toEqual(['0']);
  });

  test('erreur mathématique remontée', () => {
    expect(() => run('COMP', { fields: { expr: '1÷0' } })).toThrow(CalcError);
  });
});

describe('runMode : CMPLX et BASE', () => {
  test('CMPLX affiche partie réelle et imaginaire', () => {
    expect(run('CMPLX', { fields: { expr: '(1+2i)(3-i)' } }).lines).toEqual(['5 + 5i', '7.071067812∠45']);
    expect(run('CMPLX', { fields: { expr: '1-2i' } }).lines[0]).toBe('1 − 2i');
  });

  test('BASE affiche les quatre bases', () => {
    expect(run('BASE', { base: 'HEX', fields: { expr: 'FF+1' } }).lines).toEqual(['DEC 256', 'HEX 100', 'BIN 100000000', 'OCT 400']);
  });

  test('BASE en binaire', () => {
    expect(run('BASE', { base: 'BIN', fields: { expr: '1010+1' } }).lines[0]).toBe('DEC 11');
  });
});

describe('runMode : STAT', () => {
  const data = [[2, null], [4, null], [4, null], [4, null], [5, null], [5, null], [7, null], [9, null]];

  test('statistiques à une variable', () => {
    const lines = run('STAT', { data }).lines;
    expect(lines).toContain('n = 8');
    expect(lines).toContain('x̄ = 5');
    expect(lines).toContain('σx = 2');
    expect(lines).toContain('min = 2');
    expect(lines).toContain('max = 9');
    expect(lines.some((l) => l.startsWith('sx = '))).toBe(true);
  });

  test('régression linéaire avec ŷ et x̂', () => {
    const pairs = [[1, 2], [2, 4], [3, 6]];
    const lines = run('STAT', { data: pairs, regType: 'LIN', fields: { x: '10', y: '8' } }).lines;
    expect(lines).toContain('A = 0');
    expect(lines).toContain('B = 2');
    expect(lines).toContain('r = 1');
    expect(lines).toContain('ŷ = 20');
    expect(lines).toContain('x̂ = 4');
  });

  test('régression non linéaire sans x̂', () => {
    const pairs = [[1, 3], [2, 12], [4, 48]];
    const lines = run('STAT', { data: pairs, regType: 'PWR' }).lines;
    expect(lines.some((l) => l.startsWith('x̂'))).toBe(false);
    expect(lines).toContain('A = 3');
    expect(lines).toContain('B = 2');
  });

  test('addDatum refuse les valeurs non finies', () => {
    expect(addDatum([], 1, 2)).toEqual([[1, 2]]);
    expect(addDatum([], 1)).toEqual([[1, null]]);
    expect(() => addDatum([], NaN)).toThrow(CalcError);
    expect(() => addDatum([], 1, Infinity)).toThrow(CalcError);
  });

  test('données insuffisantes', () => {
    expect(() => run('STAT', { data: [] })).toThrow(CalcError);
  });
});

describe('runMode : EQN', () => {
  test('système 2 inconnues', () => {
    const fields = { a00: '2', a01: '1', a10: '1', a11: '3', b0: '5', b1: '10' };
    expect(run('EQN', { eqnType: 'LIN2', fields }).lines).toEqual(['x1 = 1', 'x2 = 3']);
  });

  test('système 3 inconnues', () => {
    const fields = {
      a00: '1', a01: '1', a02: '1', a10: '0', a11: '2', a12: '5', a20: '2', a21: '5', a22: '-1',
      b0: '6', b1: '-4', b2: '27',
    };
    expect(run('EQN', { eqnType: 'LIN3', fields }).lines).toEqual(['x1 = 5', 'x2 = 3', 'x3 = -2']);
  });

  test('quadratique réelle et complexe', () => {
    expect(run('EQN', { eqnType: 'QUAD', fields: { a: '1', b: '-3', c: '2' } }).lines).toEqual(['x1 = 1', 'x2 = 2']);
    expect(run('EQN', { eqnType: 'QUAD', fields: { a: '1', b: '0', c: '1' } }).lines).toEqual(['x1 = 0 + 1i', 'x2 = 0 − 1i']);
  });

  test('cubique', () => {
    const lines = run('EQN', { eqnType: 'CUBIC', fields: { a: '1', b: '-6', c: '11', d: '-6' } }).lines;
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.replace(/^x\d = /, '')).map(Number).sort((p, q) => p - q)).toEqual([1, 2, 3]);
  });

  test('système singulier et coefficient dominant nul', () => {
    expect(() => run('EQN', { eqnType: 'LIN2', fields: { a00: '1', a01: '2', a10: '2', a11: '4', b0: '1', b1: '2' } })).toThrow(CalcError);
    expect(() => run('EQN', { eqnType: 'QUAD', fields: { a: '0', b: '1', c: '1' } })).toThrow(CalcError);
  });
});

describe('runMode : MATRIX', () => {
  const fields = { A00: '1', A01: '2', A10: '3', A11: '4', B00: '0', B01: '1', B10: '1', B11: '0', k: '3' };

  test('déterminant, inverse, transposée', () => {
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, op: 'det', fields }).lines).toEqual(['det A = -2']);
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, op: 'inv', fields }).lines[1]).toBe('[ -2  1 ]');
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, op: 'T', fields }).lines[1]).toBe('[ 1  3 ]');
  });

  test('somme, produit et multiple', () => {
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, matrixOther: 'B', op: '+', fields }).lines.slice(1)).toEqual(['[ 1  3 ]', '[ 4  4 ]']);
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, matrixOther: 'B', op: '*', fields }).lines.slice(1)).toEqual(['[ 2  1 ]', '[ 4  3 ]']);
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, op: 'scale', fields }).lines.slice(1)).toEqual(['[ 3  6 ]', '[ 9  12 ]']);
  });

  test('cellules vides valent zéro', () => {
    expect(run('MATRIX', { matrix: 'A', matrixDim: 2, op: 'det', fields: {} }).lines).toEqual(['det A = 0']);
  });

  test('matrice singulière', () => {
    const sing = { A00: '1', A01: '2', A10: '2', A11: '4' };
    expect(() => run('MATRIX', { matrix: 'A', matrixDim: 2, op: 'inv', fields: sing })).toThrow(CalcError);
  });
});

describe('runMode : VECTOR', () => {
  const fields = { a0: '1', a1: '2', a2: '3', b0: '4', b1: '5', b2: '6', k: '2' };
  test('norme, produit scalaire, produit vectoriel', () => {
    expect(run('VECTOR', { vector: 'a', vectorDim: 3, op: 'norm', fields }).lines).toEqual(['|a| = 3.741657387']);
    expect(run('VECTOR', { vector: 'a', vectorDim: 3, vectorOther: 'b', op: 'dot', fields }).lines).toEqual(['a · b = 32']);
    expect(run('VECTOR', { vector: 'a', vectorDim: 3, vectorOther: 'b', op: 'cross', fields }).lines).toEqual(['a × b = [ -3  6  -3 ]']);
    expect(run('VECTOR', { vector: 'a', vectorDim: 3, vectorOther: 'b', op: '+', fields }).lines).toEqual(['a + b = [ 5  7  9 ]']);
    expect(run('VECTOR', { vector: 'a', vectorDim: 3, op: 'scale', fields }).lines).toEqual(['k·a = [ 2  4  6 ]']);
  });

  test('produit vectoriel en dimension 2 refusé', () => {
    expect(() => run('VECTOR', { vector: 'a', vectorDim: 2, vectorOther: 'b', op: 'cross', fields })).toThrow(CalcError);
  });
});

describe('runMode : TABLE, INEQ, VERIF, DIST', () => {
  test('table de X²', () => {
    expect(run('TABLE', { fields: { expr: 'X²', start: '0', end: '2', step: '1' } }).lines).toEqual([
      'X=0  f=0', 'X=1  f=1', 'X=2  f=4',
    ]);
  });

  test('table avec erreur par ligne', () => {
    expect(run('TABLE', { fields: { expr: '1÷X', start: '-1', end: '1', step: '1' } }).lines[1]).toBe('X=0  f=Math ERROR');
  });

  test('inéquation quadratique', () => {
    expect(run('INEQ', { ineqOp: '<', fields: { a: '1', b: '0', c: '-1' } }).lines).toEqual(['x ∈ (-1 ; 1)']);
    expect(run('INEQ', { ineqOp: '>=', fields: { a: '1', b: '0', c: '-1' } }).lines).toEqual(['x ∈ (−∞ ; -1]', 'x ∈ [1 ; +∞)']);
    expect(run('INEQ', { ineqOp: '<', fields: { a: '1', b: '0', c: '1' } }).lines).toEqual(['Aucune solution']);
  });

  test('vérification d’une équation', () => {
    expect(run('VERIF', { fields: { lhs: '2X+1', rhs: '7', x: '3' } }).lines[0]).toBe('Vrai');
    expect(run('VERIF', { fields: { lhs: '2X+1', rhs: '7', x: '2' } }).lines[0]).toBe('Faux');
  });

  test('distributions', () => {
    expect(run('DIST', { distKind: 'NORM_CDF', fields: { p1: '0', p2: '0', p3: '1' } }).lines).toEqual(['0.5']);
    expect(run('DIST', { distKind: 'BINOM_PD', fields: { p1: '5', p2: '2', p3: '0.5' } }).lines).toEqual(['0.3125']);
    expect(run('DIST', { distKind: 'POISSON_PD', fields: { p1: '1', p2: '0' } }).lines[0]).toBe('0.3678794412');
    expect(() => run('DIST', { distKind: 'POISSON_PD', fields: { p1: '0', p2: '0' } })).toThrow(CalcError);
    expect(run('DIST', { distKind: 'NORM_INV', fields: { p1: '0.5', p2: '10', p3: '' } }).lines[0]).toBe('10');
  });

  test('mode inconnu', () => {
    expect(() => run('XYZ', {})).toThrow(CalcError);
  });
});
