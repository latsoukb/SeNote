import { evaluate, evaluateAll } from './evaluate';
import { formatEng, formatNumber, gamma, normalPdf, toDms } from './math';
import { distribution, predictY, regress, solveInequality } from './modes';
import { CalcError } from './math';
import { parseFormat } from './prefs';

const DEG = { unit: 'DEG' };
const RAD = { unit: 'RAD' };
const GRAD = { unit: 'GRAD' };
const err = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return null;
};

describe('Gamma', () => {
  test('Γ(n+1) = n! pour n = 0 à 10', () => {
    let fact = 1;
    for (let n = 0; n <= 10; n += 1) {
      if (n > 0) fact *= n;
      expect(gamma(n + 1)).toBeCloseTo(fact, 6);
    }
  });

  test('valeurs connues', () => {
    expect(gamma(0.5)).toBeCloseTo(Math.sqrt(Math.PI), 12);
    expect(gamma(1)).toBeCloseTo(1, 12);
    expect(gamma(4.5)).toBeCloseTo(11.631728396567448, 9);
    expect(gamma(-0.5)).toBeCloseTo(-2 * Math.sqrt(Math.PI), 9);
  });

  test('dans une expression', () => {
    expect(evaluate('Gamma(5)')).toBeCloseTo(24, 9);
    expect(evaluate('Gamma(0.5)^2')).toBeCloseTo(Math.PI, 9);
    expect(evaluate('Gamma(3)+1')).toBeCloseTo(3, 9);
  });

  test('erreurs : pôles et dépassement', () => {
    expect(err(() => gamma(0))).toBeInstanceOf(CalcError);
    expect(err(() => gamma(-3))).toBeInstanceOf(CalcError);
    expect(err(() => gamma(1000))).toBeInstanceOf(CalcError);
    expect(err(() => evaluate('Gamma(0)'))).toBeInstanceOf(CalcError);
  });
});

describe('DMS : conversion en degrés, minutes, secondes', () => {
  test('affichage', () => {
    expect(toDms(1.5)).toBe('1°30\'0"');
    expect(toDms(0.25)).toBe('0°15\'0"');
    expect(toDms(-1.5)).toBe('−1°30\'0"');
    expect(toDms(1.0001)).toBe('1°0\'0.36"');
  });

  test('via formatNumber et l’option →DMS', () => {
    expect(formatNumber(2.5, { mode: 'dms' })).toBe('2°30\'0"');
    expect(formatNumber(0, { mode: 'dms' })).toBe('0°0\'0"');
  });

  test('saisie DMS puis affichage décimal', () => {
    expect(evaluate('1°30\'0"')).toBeCloseTo(1.5, 12);
    expect(evaluate('2°15\'')).toBeCloseTo(2.25, 12);
  });
});

describe('ENG : notation ingénieur', () => {
  test('exposant multiple de 3', () => {
    expect(formatEng(12345, 3)).toBe('12.3E3');
    expect(formatEng(0.00056, 3)).toBe('560E-6');
    expect(formatEng(-1.5e7, 3)).toBe('-15E6');
    expect(formatEng(1, 3)).toBe('1E0');
    expect(formatEng(999, 3)).toBe('999E0');
    expect(formatEng(1000, 3)).toBe('1E3');
  });

  test('formatNumber en mode eng', () => {
    expect(formatNumber(12345, { mode: 'eng', digits: 3 })).toBe('12.3E3');
    expect(formatNumber(0, { mode: 'eng', digits: 3 })).toBe('0');
  });

});

describe('Pol et Rec : sorties doubles', () => {
  test('Pol donne r et θ', () => {
    const [r, t] = evaluateAll('Pol(3,4)', DEG);
    expect(r).toBe(5);
    expect(t).toBeCloseTo(53.13010235, 7);
    expect(evaluateAll('Pol(-1,0)', DEG)[1]).toBe(180);
    expect(evaluateAll('Pol(0,-2)', DEG)[1]).toBe(-90);
    expect(evaluateAll('Pol(1,1)', RAD)[1]).toBeCloseTo(Math.PI / 4, 12);
    expect(evaluateAll('Pol(1,1)', GRAD)[1]).toBeCloseTo(50, 9);
  });

  test('Rec donne x et y', () => {
    expect(evaluateAll('Rec(1,90)', DEG)).toEqual([0, 1]);
    const [x, y] = evaluateAll('Rec(2,60)', DEG);
    expect(x).toBeCloseTo(1, 9);
    expect(y).toBeCloseTo(Math.sqrt(3), 9);
    const [rx, ry] = evaluateAll('Rec(1,π)', RAD);
    expect(rx).toBeCloseTo(-1, 12);
    expect(Math.abs(ry)).toBeLessThan(1e-12);
  });

  test('une seule valeur pour une autre expression', () => {
    expect(evaluateAll('2+3', DEG)).toEqual([5]);
    expect(evaluate('Pol(3,4)')).toBe(5);
    expect(evaluate('Rec(1,90)')).toBe(0);
  });

  test('erreurs d’arguments', () => {
    expect(err(() => evaluateAll('Pol(1)', DEG))).toBeInstanceOf(Error);
    expect(err(() => evaluateAll('Rec(1,2', DEG))).toBeInstanceOf(CalcError);
  });
});

describe('CMPLX : affichage polaire', () => {
});

describe('STAT : loi normale sur données', () => {
  const data = [[1, null], [2, null], [3, null]];
  const sd = Math.sqrt(2 / 3);

});

describe('INEQ : au-delà du quadratique (degré 3)', () => {
  test('x³ − x > 0 : (−1 ; 0) puis (1 ; +∞)', () => {
    expect(solveInequality([1, 0, -1, 0], '>')).toEqual([
      { lo: -1, hi: 0, loInc: false, hiInc: false },
      { lo: 1, hi: null, loInc: false, hiInc: false },
    ]);
  });

  test('x³ − x ≤ 0 : inclut les racines', () => {
    const ivs = solveInequality([1, 0, -1, 0], '<=');
    expect(ivs).toEqual([
      { lo: null, hi: -1, loInc: false, hiInc: true },
      { lo: 0, hi: 1, loInc: true, hiInc: true },
    ]);
  });

});

describe('DIST : lois complètes', () => {
  test('normale sur intervalle : P(−1 ≤ X ≤ 1)', () => {
    expect(distribution('NORM_CD_RANGE', [-1, 1, 0, 1])).toBeCloseTo(0.6826894921, 8);
    expect(distribution('NORM_CD_RANGE', [0, 0, 0, 1])).toBeCloseTo(0, 12);
    expect(err(() => distribution('NORM_CD_RANGE', [1, -1, 0, 1]))).toBeInstanceOf(CalcError);
    expect(err(() => distribution('NORM_CD_RANGE', [-1, 1, 0, 0]))).toBeInstanceOf(CalcError);
  });

  test('binomiale complète', () => {
    expect(distribution('BINOM_PD', [10, 3, 0.2])).toBeCloseTo(0.20132659, 8);
    expect(distribution('BINOM_CD', [10, 3, 0.2])).toBeCloseTo(0.8791261184, 9);
    expect(distribution('BINOM_CD', [10, 10, 0.2])).toBeCloseTo(1, 12);
    expect(err(() => distribution('BINOM_CD', [10, 3, 1.5]))).toBeInstanceOf(CalcError);
  });

  test('Poisson complète', () => {
    expect(distribution('POISSON_PD', [3, 2])).toBeCloseTo(0.2240418077, 9);
    expect(distribution('POISSON_CD', [3, 2])).toBeCloseTo(0.4231900811, 9);
    expect(err(() => distribution('POISSON_CD', [3, -1]))).toBeInstanceOf(CalcError);
  });

  test('normale inverse', () => {
    expect(distribution('NORM_INV', [0.975, 0, 1])).toBeCloseTo(1.959963985, 6);
  });

  test('géométrique', () => {
    expect(distribution('GEO_PD', [3, 0.5])).toBeCloseTo(0.125, 12);
    expect(distribution('GEO_CD', [3, 0.5])).toBeCloseTo(0.875, 12);
    expect(err(() => distribution('GEO_PD', [0, 0.5]))).toBeInstanceOf(CalcError);
    expect(err(() => distribution('GEO_CD', [2, 0]))).toBeInstanceOf(CalcError);
  });

});

describe('formats d’affichage', () => {
  test('réglages d’affichage reconnus', () => {
    expect(['norm1', 'norm2', 'fix3', 'sci0', 'eng', 'dms'].every(parseFormat)).toBe(true);
    expect(parseFormat('fix12')).toBeNull();
  });
});

describe('STAT : régression A·B^x', () => {
  test('y = 2·3^x retrouvée', () => {
    const fit = regress([[0, 2], [1, 6], [2, 18]], 'ABX');
    expect(fit.A).toBeCloseTo(2, 9);
    expect(fit.B).toBeCloseTo(3, 9);
    expect(predictY(fit, 3)).toBeCloseTo(54, 8);
  });

  test('différent de A·e^(Bx) : la base est explicite', () => {
    const exp = regress([[0, 2], [1, 6], [2, 18]], 'EXP');
    expect(exp.B).toBeCloseTo(Math.log(3), 9);
  });

  test('y ≤ 0 refusé', () => {
    expect(err(() => regress([[0, 0], [1, 2]], 'ABX'))).toBeInstanceOf(CalcError);
  });
});
