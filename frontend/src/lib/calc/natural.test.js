import { COLS, ROWS, renderLcd } from './lcd';
import { initialState, press, wake } from './machine';
import { layout } from './natural';
import { calc, random, screen, start, type } from './testKeys';

const line = (keys, mode) => screen(type(start(mode), keys))[0];

describe('cases vides et saisie', () => {
  test.each([
    ['frac', '□⌟□'], ['3 frac', '3⌟□'], ['3 frac 4', '3⌟4'], ['S frac', '□⌟□⌟□'], ['sqrt', '√(□)'], ['sqrt 2', '√(2)'], ['S sqrt', '³√(□)'],
    ['S pow', '□ˣ√(□)'], ['5 pow', '5^(□)'], ['S ln', 'e^(□)'], ['S log', '10^(□)'], ['logab', 'log(□,□)'], ['S hyp', '|□|'],
    ['integ', '∫(□,□,□)'], ['S integ', 'd/dx(□,□)'], ['S logab', 'Σ(□,□,□)'], ['A logab', 'Π(□,□,□)'],
  ])('%s → %s', (keys, want) => expect(line(keys)).toBe(want));

  test('la touche fraction prend le terme qui précède', () => {
    expect(line('1 + 2 3 frac 4')).toBe('1+23⌟4');
    expect(line('( 1 + 2 ) frac 4')).toBe('(1+2)⌟4');
    expect(line('sqrt 2 right frac 4')).toBe('√(2)⌟4');
    expect(line('2 pow 3 right frac 4')).toBe('2^(3)⌟4');
    expect(line('5 pow frac')).toBe('5^(□⌟□)');
    expect(calc('( 1 + 2 ) frac 6 =')).toBe('1/2');
  });

  test('une case oubliée donne Syntax ERROR', () => {
    expect(screen(type(start(), '3 frac ='))[0]).toBe('Syntax ERROR');
    expect(screen(type(start(), 'integ A close right 0 ='))[0]).toBe('Syntax ERROR');
  });
});

describe('flèches, case par case', () => {
  test('◀ ▶ parcourent fonction, borne basse, borne haute, puis la suite', () => {
    let s = type(start(), 'integ');
    const at = [s.cur];
    for (let i = 0; i < 3; i += 1) { s = press(s, 'right', { random }); at.push(s.cur); }
    expect(at).toEqual([1, 2, 3, 4]);
    s = type(s, 'left left');
    expect(line('integ A close sq right 0 right 3 right + 1')).toBe('∫(X²,0,3)+1');
    expect(screen(type(s, '7'))[0]).toBe('∫(□,7,□)');
    expect(calc('integ A close sq right 0 right 3 right + 1 =')).toBe('10');
  });
  test('▲ ▼ : fraction, intégrale, somme, exposant', () => {
    expect(line('frac down 4 up 3')).toBe('3⌟4');
    expect(line('integ right 1 up 2')).toBe('∫(□,1,2)');
    expect(line('S logab right 1 up 9')).toBe('Σ(□,1,9)');
    expect(line('S frac 1 right 2 down 3')).toBe('1⌟2⌟3');
    expect(calc('S logab A close right 1 up 1 0 =')).toBe('55');
  });
  test('▲ hors d’une structure rappelle toujours le calcul précédent', () => {
    expect(screen(type(start(), '1 frac 2 = 5 = up up'))[0]).toBe('1⌟2');
  });
  test('fractions imbriquées, racine de fraction, puissance de puissance', () => {
    expect(calc('1 frac 1 + 1 frac 2 =')).toBe('2/3');
    expect(calc('sqrt 9 frac 4 =')).toBe('3/2');
    expect(calc('2 pow 3 right pow 2 =')).toBe('64');
    expect(calc('2 pow 3 pow 2 =')).toBe('512');
    expect(calc('neg 2 pow 2 =')).toBe('-4');
    expect(calc('2 sqrt 9 right + 1 =')).toBe('7');
    expect(calc('sin 3 0 ) pow 2 =')).toBe('1/4');
    expect(calc('sqrt 3 right frac 2 right mul 2 =')).toBe('√3');
    expect(calc('1 0 S log 2 right =')).toBe('1000');
    expect(calc('frac 1 right 2 right pow 2 =')).toBe('1/4');
  });
  test('réutiliser le résultat', () => {
    expect(calc('8 = frac 2 =')).toBe('4');
    expect(calc('3 = pow 2 =')).toBe('9');
  });
});

describe('effacer', () => {
  test('DEL vide la case, puis retire la structure sans perdre le reste', () => {
    expect(line('3 frac 4 del')).toBe('3⌟□');
    expect(line('3 frac 4 del del')).toBe('3⌟□');
    expect(line('3 frac 4 del del del')).toBe('□⌟□');
    expect(line('sqrt 5 left del')).toBe('5');
    expect(line('2 pow del')).toBe('2');
  });
});

describe('ailleurs', () => {
  test('LineIO reste sur une ligne', () => {
    const s = type(start('COMP', { io: 'line' }), '1 frac 3');
    expect(s.buf).toEqual(['1', '⌟', '3']);
    expect(calc('logab 2 S close 8 =', 'COMP', { io: 'line' })).toBe('3');
  });
  test('complexes, matrices, table', () => {
    expect(calc('frac 1 + eng right 2 =', 'CMPLX')).toBe('1⌟2+1⌟2i');
    expect(calc('( 1 + eng ) pow 2 =', 'CMPLX')).toBe('2i');
  });
  test('séparateurs refusés dans une case', () => {
    expect(type(start(), 'sqrt 4 A integ').buf).toEqual(['{sqrt', '4', '}']);
  });
});

describe('ouverture en mode COMP', () => {
  test.each(['CMPLX', 'STAT', 'BASE', 'EQN', 'MATRIX', 'TABLE', 'VECTOR', 'INEQ', 'VERIF', 'DIST'])('depuis %s', (mode) => {
    const s = wake(initialState({ mode, palette: 'rose' }));
    expect([s.mode, s.scr.t, s.shell]).toEqual(['COMP', 'calc', 'rose']);
    expect(screen(type(s, '1 + 1 =')).pop()).toBe('2');
  });
  test('garde le calcul en cours, ferme un menu, rallume', () => {
    const s = type(start(), '1 2 +');
    expect(wake(s)).toBe(s);
    expect(wake(type(s, 'mode')).buf).toEqual(['1', '2', '+']);
    expect(wake(type(s, 'S ac')).off).toBe(false);
  });
});

test('une case vide ne ressemble jamais à un zéro', () => {
  const dots = (keys) => renderLcd(type(start(), keys)).on.join('');
  expect(dots('integ 5 right right 3')).not.toBe(dots('integ 5 right 0 right 3'));
  expect(dots('5 pow left right')).not.toBe(dots('5 pow 0'));
});

describe('solidité', () => {
  test('au hasard : écran valide, curseur visible, chaque position a sa place, structures équilibrées', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const keys = ['frac', 'sqrt', 'pow', 'integ', 'logab', 'inv', 'sq', 'left', 'right', 'up', 'down', 'del', 'del', '1', '2', 'add', 'neg', 'open', 'close', 'shift', 'alpha', 'ln', 'hyp', 'exp10'];
    let s = start();
    for (let i = 0; i < 6000; i += 1) {
      s = press(s, i % 90 === 0 ? 'ac' : keys[Math.floor(rnd() * keys.length)], { random });
      if (s.err || s.scr.t !== 'calc') { s = press(s, 'ac', { random }); continue; }
      const { carets } = layout(s.buf);
      expect(carets.map((c) => c.i).sort((a, b) => a - b)).toEqual(s.buf.map((_, k) => k).concat(s.buf.length));
      const depth = s.buf.reduce((d, t) => { const n = d + (t[0] === '{' ? 1 : t === '}' ? -1 : 0); expect(n).toBeGreaterThanOrEqual(0); return n; }, 0);
      expect(depth).toBe(0);
      const { cursor } = renderLcd(s);
      if (cursor) {
        expect(cursor.x).toBeGreaterThanOrEqual(0); expect(cursor.x).toBeLessThan(COLS);
        expect(cursor.y).toBeGreaterThanOrEqual(0); expect(cursor.y).toBeLessThan(ROWS);
      }
    }
  });
});
