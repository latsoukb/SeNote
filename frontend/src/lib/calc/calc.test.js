import { evaluate, evaluateComplex, roundSig } from './evaluate';
import { parse, tokenize } from './parser';
import {
  cabs,
  cx,
  formatNumber,
  factorial,
  nCr,
  nPr,
  erf,
  stdNormalCdf,
  normalInv,
  normalPdf,
  polyRoots,
  CalcError,
  det,
  inverse,
} from './math';
import {
  baseViews,
  distribution,
  evaluateBase,
  matrixOp,
  predictX,
  predictY,
  regress,
  solvePolynomial,
  solveQuadratic,
  solveInequality,
  solveSystem,
  statOneVar,
  tableValues,
  vectorOp,
  verify,
} from './modes';

const DEG = { unit: 'DEG' };
const RAD = { unit: 'RAD' };
const GRAD = { unit: 'GRAD' };
const near = (a, b, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(eps * Math.max(1, Math.abs(b)));
const ev = (src, opts = DEG) => evaluate(src, opts);
const err = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return null;
};

describe('COMP : arithmétique et priorités', () => {
  test.each([
    ['1+2', 3],
    ['7-10', -3],
    ['6×7', 42],
    ['8÷4', 2],
    ['2^10', 1024],
    ['2^-1', 0.5],
    ['-2^2', -4],
    ['(-2)^2', 4],
    ['2^3^2', 512],
    ['1+2×3', 7],
    ['(1+2)×3', 9],
    ['10-4-3', 3],
    ['16÷4÷2', 2],
    ['1÷2π', 1 / (2 * Math.PI)],
    ['2π', 2 * Math.PI],
    ['3(4)', 12],
    ['(2)(3)', 6],
    ['+5', 5],
    ['--5', 5],
    ['2×-3', -6],
    ['0.5+0.25', 0.75],
    ['.5×4', 2],
  ])('%s = %p', (src, expected) => {
    near(ev(src), expected);
  });

  test('x² x³ x⁻¹ et factorielle', () => {
    expect(ev('5²')).toBe(25);
    expect(ev('2³')).toBe(8);
    expect(ev('4⁻¹')).toBe(0.25);
    expect(ev('5!')).toBe(120);
    expect(ev('0!')).toBe(1);
    expect(ev('(2+3)!')).toBe(120);
  });

  test('racines et cubique', () => {
    expect(ev('√(16)')).toBe(4);
    expect(ev('√16')).toBe(4);
    expect(ev('∛(27)')).toBe(3);
    expect(ev('∛(-8)')).toBe(-2);
    expect(ev('sqrt(2)')).toBeCloseTo(Math.SQRT2, 12);
    expect(ev('cbrt(64)')).toBeCloseTo(4, 12);
  });

  test('constantes pi et e', () => {
    expect(ev('pi')).toBeCloseTo(Math.PI, 12);
    expect(ev('π')).toBeCloseTo(Math.PI, 12);
    expect(ev('e')).toBeCloseTo(Math.E, 12);
    expect(ev('e^1')).toBeCloseTo(Math.E, 12);
  });

  test('ans et variables mémoire', () => {
    expect(ev('A+1', { unit: 'DEG', vars: { A: 4 } })).toBe(5);
    expect(ev('B', { unit: 'DEG' })).toBe(0);
    expect(ev('ans×2', { unit: 'DEG', vars: { ans: 21 } })).toBe(42);
    expect(ev('Asin30', { unit: 'DEG', vars: { A: 2 } })).toBe(1);
  });

  test('Ran# donne trois décimales dans [0 ; 1[', () => {
    const v = evaluate('Ran#', { unit: 'DEG', random: () => 0.123456 });
    expect(v).toBe(0.123);
    expect(evaluate('Ran#', { unit: 'DEG', random: () => 0.9999 })).toBe(1);
  });

  test('nPr nCr en infixe et fonction', () => {
    expect(ev('5nPr2')).toBe(20);
    expect(ev('5nCr2')).toBe(10);
    expect(ev('10nCr0')).toBe(1);
    expect(nPr(6, 0)).toBe(1);
    expect(nCr(52, 5)).toBe(2598960);
  });

  test('Pol renvoie le module, arg et conj sur un réel', () => {
    expect(ev('Pol(3,4)')).toBe(5);
    expect(ev('arg(-2)')).toBe(180);
    expect(ev('conj(3)')).toBe(3);
  });

  test('partie entière et fractionnaire', () => {
    expect(ev('int(-3.7)')).toBe(-3);
    expect(ev('frac(3.25)')).toBeCloseTo(0.25, 12);
    expect(ev('abs(-9)')).toBe(9);
  });

  test('logarithmes et exponentielles', () => {
    expect(ev('log(1000)')).toBeCloseTo(3, 12);
    expect(ev('ln(e)')).toBeCloseTo(1, 12);
    expect(ev('exp(0)')).toBe(1);
    expect(ev('10^2')).toBe(100);
  });

  test('hyperboliques et réciproques', () => {
    expect(ev('sinh(0)')).toBe(0);
    expect(ev('cosh(0)')).toBe(1);
    expect(ev('tanh(0)')).toBe(0);
    expect(ev('asinh(0)')).toBe(0);
    expect(ev('acosh(1)')).toBe(0);
    expect(ev('atanh(0)')).toBe(0);
  });

  test('DMS : 1°30\'0" = 1,5 degré', () => {
    expect(ev('1°30\'0"')).toBeCloseTo(1.5, 12);
    expect(ev('30°')).toBe(30);
    expect(ev('1°30\'')).toBeCloseTo(1.5, 12);
  });
});

describe('COMP : trigonométrie en DEG, RAD et GRAD', () => {
  test('DEG : valeurs exactes aux quarts de tour', () => {
    expect(ev('sin(30)')).toBe(0.5);
    expect(ev('cos(60)')).toBe(0.5);
    expect(ev('sin(90)')).toBe(1);
    expect(ev('cos(180)')).toBe(-1);
    expect(ev('sin(180)')).toBe(0);
    expect(ev('tan(45)')).toBeCloseTo(1, 12);
    expect(ev('sin(-90)')).toBe(-1);
    expect(ev('cos(270)')).toBe(0);
  });

  test('DEG : tangente de 90° est une erreur mathématique', () => {
    expect(err(() => ev('tan(90)'))).toBeInstanceOf(CalcError);
  });

  test('DEG : réciproques en degrés', () => {
    expect(ev('asin(1)')).toBe(90);
    expect(ev('acos(0)')).toBe(90);
    expect(ev('atan(1)')).toBe(45);
    expect(err(() => ev('asin(2)'))).toBeInstanceOf(CalcError);
    expect(err(() => ev('acos(-1.5)'))).toBeInstanceOf(CalcError);
  });

  test('RAD : fonctions en radians', () => {
    expect(ev('sin(π÷2)', RAD)).toBeCloseTo(1, 12);
    expect(ev('cos(0)', RAD)).toBe(1);
    expect(ev('asin(1)', RAD)).toBeCloseTo(Math.PI / 2, 12);
    expect(ev('atan(1)', RAD)).toBeCloseTo(Math.PI / 4, 12);
    expect(ev('tan(π÷4)', RAD)).toBeCloseTo(1, 12);
  });

  test('GRAD : 100 gon = 90°', () => {
    expect(ev('sin(100)', GRAD)).toBe(1);
    expect(ev('cos(200)', GRAD)).toBe(-1);
    expect(ev('asin(1)', GRAD)).toBe(100);
    expect(err(() => ev('tan(100)', GRAD))).toBeInstanceOf(CalcError);
  });

  test('la même expression change avec l’unité', () => {
    expect(ev('sin(30)', DEG)).toBeCloseTo(0.5, 12);
    expect(ev('sin(30)', RAD)).toBeCloseTo(Math.sin(30), 12);
    expect(ev('sin(30)', GRAD)).toBeCloseTo(Math.sin((30 * Math.PI) / 200), 12);
  });

  test('sin 30 sans parenthèses', () => {
    expect(ev('sin30')).toBe(0.5);
    expect(ev('sin 30+1')).toBeCloseTo(1.5, 12);
  });
});

describe('COMP : erreurs', () => {
  test.each([
    ['1÷0'],
    ['0^-1'],
    ['(-8)^(1/3)'],
    ['√(-1)'],
    ['ln(0)'],
    ['log(-2)'],
    ['0⁻¹'],
    ['(-1)!'],
    ['2.5!'],
    ['70!'],
    ['5nPr7'],
    ['sin(1÷0)'],
  ])('%s → erreur mathématique', (src) => {
    const e = err(() => ev(src));
    expect(e).toBeInstanceOf(CalcError);
    expect(e.kind).toBe('math');
  });

  test.each([
    ['2+'],
    ['(2'],
    ['2)'],
    ['*3'],
    ['sin('],
    ['@'],
    [''],
    ['z'],
  ])('%s → erreur de syntaxe', (src) => {
    const e = err(() => ev(src));
    expect(e).toBeInstanceOf(CalcError);
    expect(e.kind).toBe('syntax');
  });

  test('tokenize découpe les symboles de l’écran', () => {
    expect(tokenize('2×3÷4').map((t) => t.v)).toEqual([2, '*', 3, '/', 4]);
    expect(tokenize('4⁻¹')[1]).toEqual({ t: 'op', v: 'inv' });
  });

  test('parse refuse une expression vide', () => {
    expect(() => parse('')).toThrow();
  });
});

describe('formatage', () => {
  test('Norm : jusqu’à 10 chiffres, scientifique hors de [1e-9 ; 1e10[', () => {
    expect(formatNumber(1 / 3)).toBe('0.3333333333');
    expect(formatNumber(2)).toBe('2');
    expect(formatNumber(-0.5)).toBe('-0.5');
    expect(formatNumber(1e10)).toBe('1E10');
    expect(formatNumber(1.5e-10)).toBe('1.5E-10');
    expect(formatNumber(0)).toBe('0');
  });

  test('Fix et Sci', () => {
    expect(formatNumber(3.14159, { mode: 'fix', digits: 2 })).toBe('3.14');
    expect(formatNumber(1234.5, { mode: 'sci', digits: 3 })).toBe('1.23E3');
    expect(formatNumber(0.0001234, { mode: 'sci', digits: 2 })).toBe('1.2E-4');
  });

  test('roundSig supprime les erreurs d’arrondi', () => {
    expect(roundSig(0.49999999999999994)).toBe(0.5);
  });
});

describe('CMPLX', () => {
  const C = { unit: 'DEG' };
  test('arithmétique', () => {
    expect(evaluateComplex('(1+2i)+(3-i)', C)).toEqual(cx(4, 1));
    expect(evaluateComplex('(1+2i)×(3-i)', C)).toEqual(cx(5, 5));
    const q = evaluateComplex('(1+i)÷(1-i)', C);
    near(q.re, 0);
    near(q.im, 1);
  });

  test('puissance entière et racine carrée', () => {
    expect(evaluateComplex('i^2', C)).toEqual(cx(-1, 0));
    expect(evaluateComplex('i^3', C).im).toBe(-1);
    const r = evaluateComplex('√(-4)', C);
    near(r.re, 0);
    near(r.im, 2);
  });

  test('module, argument et conjugué', () => {
    expect(evaluateComplex('abs(3+4i)', C).re).toBe(5);
    expect(evaluateComplex('arg(i)', C).re).toBeCloseTo(90, 12);
    expect(evaluateComplex('conj(1+2i)', C)).toEqual(cx(1, -2));
    expect(evaluateComplex('Re(1+2i)', C)).toEqual(cx(1, 0));
    expect(evaluateComplex('Im(1+2i)', C)).toEqual(cx(2, 0));
    expect(cabs(cx(3, 4))).toBe(5);
  });

  test('exp et ln complexes, sin et cos', () => {
    const e = evaluateComplex('exp(iπ)', { unit: 'RAD' });
    near(e.re, -1);
    near(e.im, 0, 1e-12);
    const l = evaluateComplex('ln(-1)', { unit: 'RAD' });
    near(l.im, Math.PI);
    const s = evaluateComplex('sin(0)', C);
    near(s.re, 0);
    const c = evaluateComplex('cos(0)', C);
    near(c.re, 1);
  });

  test('division par zéro complexe', () => {
    expect(err(() => evaluateComplex('1÷0', C))).toBeInstanceOf(CalcError);
  });
});

describe('BASE-N', () => {
  test('décimal, hexadécimal, binaire, octal', () => {
    expect(evaluateBase('255', 10)).toBe(255);
    expect(evaluateBase('FF', 16)).toBe(255);
    expect(evaluateBase('1010', 2)).toBe(10);
    expect(evaluateBase('17', 8)).toBe(15);
  });

  test('arithmétique et priorités', () => {
    expect(evaluateBase('1010+11', 2)).toBe(13);
    expect(evaluateBase('(1+2)×3', 10)).toBe(9);
    expect(evaluateBase('10÷3', 10)).toBe(3);
    expect(evaluateBase('-7÷2', 10)).toBe(-3);
    expect(evaluateBase('A×2', 16)).toBe(20);
    expect(evaluateBase('1+2×3', 10)).toBe(7);
  });

  test('opérateurs logiques', () => {
    expect(evaluateBase('1100 and 1010', 2)).toBe(8);
    expect(evaluateBase('1100or1010', 2)).toBe(14);
    expect(evaluateBase('1100xor1010', 2)).toBe(6);
    expect(evaluateBase('not(0)', 10)).toBe(-1);
  });

  test('affichage dans les quatre bases', () => {
    expect(baseViews(255)).toEqual({ DEC: '255', HEX: 'FF', BIN: '11111111', OCT: '377' });
    expect(baseViews(-1).HEX).toBe('FFFFFFFF');
    expect(baseViews(-1).DEC).toBe('-1');
  });

  test('erreurs : chiffre hors base, division par zéro, dépassement', () => {
    expect(err(() => evaluateBase('102', 2))).toBeInstanceOf(CalcError);
    expect(err(() => evaluateBase('5÷0', 10))).toBeInstanceOf(CalcError);
    expect(err(() => evaluateBase('2147483647+1', 10))).toBeInstanceOf(CalcError);
    expect(err(() => evaluateBase('(1', 10))).toBeInstanceOf(CalcError);
  });
});

describe('STAT', () => {
  test('une variable', () => {
    const s = statOneVar([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s.n).toBe(8);
    expect(s.sum).toBe(40);
    expect(s.sumSq).toBe(232);
    expect(s.mean).toBe(5);
    expect(s.sdPop).toBeCloseTo(2, 12);
    expect(s.sdSample).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect(s.min).toBe(2);
    expect(s.max).toBe(9);
  });

  test('écart-type échantillon absent pour un seul point', () => {
    expect(statOneVar([3]).sdSample).toBeNull();
  });

  test('régression linéaire', () => {
    const fit = regress([[1, 2], [2, 4], [3, 6]], 'LIN');
    near(fit.A, 0);
    near(fit.B, 2);
    near(fit.r, 1);
    expect(predictY(fit, 10)).toBeCloseTo(20, 9);
    expect(predictX(fit, 8)).toBeCloseTo(4, 9);
  });

  test('régression logarithmique, exponentielle, puissance, inverse', () => {
    const log = regress([[1, 0], [Math.E, 1], [Math.E ** 2, 2]], 'LOG');
    near(log.A, 0);
    near(log.B, 1);
    const exp = regress([[0, 2], [1, 2 * Math.E], [2, 2 * Math.E ** 2]], 'EXP');
    near(exp.A, 2);
    near(exp.B, 1);
    const pwr = regress([[1, 3], [2, 12], [4, 48]], 'PWR');
    near(pwr.A, 3);
    near(pwr.B, 2);
    const inv = regress([[1, 5], [2, 3], [4, 2]], 'INV');
    expect(inv.type).toBe('INV');
    expect(predictY(inv, 1)).toBeCloseTo(inv.A + inv.B, 9);
  });

  test('régression quadratique exacte', () => {
    const f = (x) => 1 + 2 * x + 3 * x * x;
    const fit = regress([0, 1, 2, 3].map((x) => [x, f(x)]), 'QUAD');
    near(fit.A, 1);
    near(fit.B, 2);
    near(fit.C, 3);
    expect(predictY(fit, 4)).toBeCloseTo(f(4), 8);
  });

  test('domaine des régressions', () => {
    expect(err(() => regress([[0, 1], [1, 2]], 'LOG'))).toBeInstanceOf(CalcError);
    expect(err(() => regress([[1, 0], [2, 2]], 'EXP'))).toBeInstanceOf(CalcError);
    expect(err(() => regress([[1, 1]], 'LIN'))).toBeInstanceOf(CalcError);
    expect(err(() => regress([[1, 1], [2, 2]], 'XYZ'))).toBeInstanceOf(CalcError);
    expect(err(() => predictX(regress([[1, 1], [2, 2]], 'LOG'), 2))).toBeInstanceOf(CalcError);
  });
});

describe('EQN', () => {
  test('système linéaire 2×2 et 3×3', () => {
    const [x, y] = solveSystem([[2, 1], [1, 3]], [5, 10]);
    near(x, 1);
    near(y, 3);
    const s = solveSystem([[1, 1, 1], [0, 2, 5], [2, 5, -1]], [6, -4, 27]);
    near(s[0], 5);
    near(s[1], 3);
    near(s[2], -2);
  });

  test('système singulier', () => {
    expect(err(() => solveSystem([[1, 2], [2, 4]], [1, 2]))).toBeInstanceOf(CalcError);
  });

  test('quadratique réelle et complexe', () => {
    const [r1, r2] = solveQuadratic(1, -3, 2);
    expect(r1.re).toBe(1);
    expect(r2.re).toBe(2);
    const [c1, c2] = solveQuadratic(1, 0, 1);
    expect(c1).toEqual(cx(0, 1));
    expect(c2).toEqual(cx(0, -1));
    expect(err(() => solveQuadratic(0, 1, 1))).toBeInstanceOf(CalcError);
  });

  test('cubique : trois racines réelles et une paire complexe', () => {
    const roots = solvePolynomial([1, -6, 11, -6]).map((r) => r.re).sort((a, b) => a - b);
    near(roots[0], 1);
    near(roots[1], 2);
    near(roots[2], 3);
    const complex = solvePolynomial([1, 0, 0, -1]).filter((r) => Math.abs(r.im) > 0);
    expect(complex.length).toBe(2);
  });

  test('degré et coefficient dominant', () => {
    expect(err(() => solvePolynomial([0, 1, 1]))).toBeInstanceOf(CalcError);
    expect(err(() => solvePolynomial([1]))).toBeInstanceOf(CalcError);
    near(polyRoots([1, -4])[0].re, 4);
  });
});

describe('MATRIX', () => {
  const A = [[1, 2], [3, 4]];
  const B = [[0, 1], [1, 0]];
  test('déterminant et inverse', () => {
    near(det(A), -2);
    near(matrixOp('det', A), -2);
    const inv = matrixOp('inv', A);
    near(inv[0][0], -2);
    near(inv[0][1], 1);
    near(inv[1][0], 1.5);
    near(inv[1][1], -0.5);
    const diag = inverse([[2, 0], [0, 4]]);
    near(diag[0][0], 0.5);
    near(diag[1][1], 0.25);
    near(diag[0][1], 0);
  });

  test('transposée, somme, différence, produit, multiple', () => {
    expect(matrixOp('T', [[1, 2, 3]])).toEqual([[1], [2], [3]]);
    expect(matrixOp('+', A, B)).toEqual([[1, 3], [4, 4]]);
    expect(matrixOp('-', A, B)).toEqual([[1, 1], [2, 4]]);
    expect(matrixOp('*', A, B)).toEqual([[2, 1], [4, 3]]);
    expect(matrixOp('scale', A, null, 3)).toEqual([[3, 6], [9, 12]]);
  });

  test('dimensions incompatibles et matrice singulière', () => {
    expect(err(() => matrixOp('+', A, [[1]]))).toBeInstanceOf(CalcError);
    expect(err(() => matrixOp('*', [[1, 2]], [[1, 2]]))).toBeInstanceOf(CalcError);
    expect(err(() => matrixOp('det', [[1, 2, 3]]))).toBeInstanceOf(CalcError);
    expect(err(() => matrixOp('inv', [[1, 2], [2, 4]]))).toBeInstanceOf(CalcError);
  });

  test('déterminant 3×3', () => {
    near(det([[2, 0, 1], [1, 3, 2], [1, 1, 2]]), 6);
  });
});

describe('VECTOR', () => {
  const u = [1, 2, 3];
  const v = [4, 5, 6];
  test('somme, différence, produit scalaire, produit vectoriel, norme', () => {
    expect(vectorOp('+', u, v)).toEqual([5, 7, 9]);
    expect(vectorOp('-', u, v)).toEqual([-3, -3, -3]);
    expect(vectorOp('dot', u, v)).toBe(32);
    expect(vectorOp('cross', [1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(vectorOp('norm', [3, 4])).toBe(5);
    expect(vectorOp('scale', u, null, 2)).toEqual([2, 4, 6]);
  });

  test('erreurs de dimension', () => {
    expect(err(() => vectorOp('+', u, [1, 2]))).toBeInstanceOf(CalcError);
    expect(err(() => vectorOp('cross', [1, 2], [3, 4]))).toBeInstanceOf(CalcError);
  });
});

describe('TABLE', () => {
  test('table de X²+1 de 0 à 2 pas 0,5', () => {
    const rows = tableValues('X²+1', { start: 0, end: 2, step: 0.5 }, DEG);
    expect(rows.map((r) => r.x)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(rows.map((r) => r.y)).toEqual([1, 1.25, 2, 3.25, 5]);
  });

  test('une ligne d’erreur reste vide sans arrêter la table', () => {
    const rows = tableValues('1÷X', { start: -1, end: 1, step: 1 }, DEG);
    expect(rows[1].y).toBeNull();
    expect(rows[0].y).toBe(-1);
  });

  test('table trigonométrique en degrés', () => {
    const rows = tableValues('sin(X)', { start: 0, end: 90, step: 30 }, DEG);
    expect(rows.map((r) => r.y)).toEqual([0, 0.5, expect.any(Number), 1]);
  });

  test('bornes et plage', () => {
    expect(err(() => tableValues('X', { start: 0, end: 10, step: 0 }))).toBeInstanceOf(CalcError);
    expect(err(() => tableValues('X', { start: 0, end: 1000, step: 1 }))).toBeInstanceOf(CalcError);
  });
});

describe('INEQ', () => {
  test('linéaire : 2x − 4 > 0', () => {
    expect(solveInequality([2, -4], '>')).toEqual([{ lo: 2, hi: null, loInc: false, hiInc: false }]);
  });

  test('linéaire avec égalité : 2x − 4 ≤ 0', () => {
    expect(solveInequality([2, -4], '<=')).toEqual([{ lo: null, hi: 2, loInc: false, hiInc: true }]);
  });

  test('quadratique : x² − 1 < 0 donne ]−1 ; 1[', () => {
    expect(solveInequality([1, 0, -1], '<')).toEqual([{ lo: -1, hi: 1, loInc: false, hiInc: false }]);
  });

  test('quadratique : x² − 1 ≥ 0 donne deux demi-droites fermées', () => {
    expect(solveInequality([1, 0, -1], '>=')).toEqual([
      { lo: null, hi: -1, loInc: false, hiInc: true },
      { lo: 1, hi: null, loInc: true, hiInc: false },
    ]);
  });

  test('pas de racine réelle : x² + 1 > 0 est toujours vrai', () => {
    expect(solveInequality([1, 0, 1], '>')).toEqual([{ lo: null, hi: null, loInc: false, hiInc: false }]);
    expect(solveInequality([1, 0, 1], '<')).toEqual([]);
  });

  test('degré au-delà de 3 refusé', () => {
    expect(err(() => solveInequality([1, 0, 0, 0, 0], '>'))).toBeInstanceOf(CalcError);
  });
});

describe('VERIF', () => {
  test('identité vérifiée', () => {
    expect(verify('X²', 'X×X', 3, DEG).ok).toBe(true);
  });

  test('équation vraie pour X=3 et fausse pour X=2', () => {
    expect(verify('2X+1', '7', 3, DEG).ok).toBe(true);
    expect(verify('2X+1', '7', 2, DEG).ok).toBe(false);
  });

  test('valeurs calculées retournées', () => {
    expect(verify('X', '2', 5, DEG)).toMatchObject({ lhs: 5, rhs: 2, ok: false });
  });
});

describe('DIST', () => {
  test('loi normale centrée réduite', () => {
    near(normalPdf(0), 1 / Math.sqrt(2 * Math.PI));
    near(stdNormalCdf(0), 0.5);
    near(stdNormalCdf(1.96), 0.9750021, 1e-6);
    near(stdNormalCdf(-1.96), 0.0249979, 1e-6);
    near(erf(1), 0.8427007929, 1e-9);
    near(erf(-0.5), -0.5204998778, 1e-9);
    near(erf(4), 0.9999999846, 1e-9);
    near(normalInv(0.975), 1.959964, 1e-5);
  });

  test('loi normale avec moyenne et écart-type', () => {
    near(distribution('NORM_CDF', [10, 10, 2]), 0.5);
    near(distribution('NORM_CDF', [12, 10, 2]), 0.8413447, 1e-6);
    near(distribution('NORM_PDF', [10, 10, 2]), 1 / (2 * Math.sqrt(2 * Math.PI)));
    near(distribution('NORM_INV', [0.5, 10, 2]), 10, 1e-6);
  });

  test('loi binomiale : P(X=2) et P(X≤2) pour n=5, p=0,5', () => {
    near(distribution('BINOM_PD', [5, 2, 0.5]), 10 / 32);
    near(distribution('BINOM_CD', [5, 2, 0.5]), 16 / 32);
    expect(distribution('BINOM_CD', [5, 5, 0.3])).toBeCloseTo(1, 12);
    expect(err(() => distribution('BINOM_PD', [5, 7, 0.5]))).toBeInstanceOf(CalcError);
  });

  test('loi de Poisson : P(X=0) et P(X≤1) pour λ=2', () => {
    near(distribution('POISSON_PD', [2, 0]), Math.exp(-2));
    near(distribution('POISSON_CD', [2, 1]), 3 * Math.exp(-2));
    expect(err(() => distribution('POISSON_PD', [0, 1]))).toBeInstanceOf(CalcError);
  });

  test('bornes des fonctions', () => {
    expect(err(() => distribution('NORM_INV', [0, 0, 1]))).toBeInstanceOf(CalcError);
    expect(err(() => distribution('NORM_PDF', [0, 0, 0]))).toBeInstanceOf(CalcError);
    expect(err(() => distribution('UNKNOWN', []))).toBeInstanceOf(CalcError);
  });
});

describe('math de base', () => {
  test('factorielle et combinaisons', () => {
    expect(factorial(10)).toBe(3628800);
    expect(err(() => factorial(70))).toBeInstanceOf(CalcError);
    expect(nCr(5, 0)).toBe(1);
    expect(err(() => nCr(3, 5))).toBeInstanceOf(CalcError);
  });

  test('solveQuadratic accepte les coefficients réels', () => {
    const [r1] = solveQuadratic(2, -4, -6);
    expect(r1.re).toBe(-1);
  });
});
