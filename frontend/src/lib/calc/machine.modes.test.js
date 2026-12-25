import { calc, last, screen, start, type } from './testKeys';

describe('les dix autres modes', () => {
  test('MODE : les onze modes sur deux pages', () => {
    const s = type(start(), 'mode');
    const two = type(s, 'down');
    const all = [...screen(s), ...screen(two)].join(' ');
    ['COMP', 'CMPLX', 'STAT', 'BASE-N', 'EQN', 'MATRIX', 'TABLE', 'VECTOR', 'INEQ', 'VERIF', 'DIST'].forEach((m) => expect(all).toContain(m));
    expect(type(s, '2').mode).toBe('CMPLX');
    expect(type(two, '3').mode).toBe('DIST');
  });

  test('CMPLX', () => {
    expect(calc('( 1 + 2 eng ) ( 3 - eng ) =', 'CMPLX')).toBe('5+5i');
    expect(calc('1 - eng =', 'CMPLX')).toBe('1-i');
    expect(calc('eng sq =', 'CMPLX')).toBe('-1');
    expect(screen(type(start('CMPLX'), '1 + eng S 2 3 =')).slice(-1)).toEqual(['√2∠45']);
    expect(calc('2 S neg 9 0 =', 'CMPLX')).toBe('2i');
    expect(calc('S 2 1 eng =', 'CMPLX')).toBe('90');
    expect(calc('S 2 2 1 + eng =', 'CMPLX')).toBe('1-i');
    expect(calc('tan 4 5 =', 'CMPLX')).toBe('1');
  });

  test('BASE-N', () => {
    expect(calc('1 0 + 5 = pow', 'BASE')).toBe('F');
    expect(calc('1 0 = log', 'BASE')).toBe('1010');
    expect(calc('8 = ln', 'BASE')).toBe('10');
    expect(calc('pow tan tan + 1 =', 'BASE')).toBe('100');
    expect(calc('1 2 S 3 1 1 0 =', 'BASE')).toBe('8');
    expect(calc('S 3 5 0 =', 'BASE')).toBe('-1');
    expect(calc('pow S 3 7 1 0 =', 'BASE')).toBe('A');
    expect(screen(type(start('BASE'), 'neg 1 = log')).slice(1)).toEqual(['1111111111111111', '1111111111111111']);
    expect(type(start('BASE'), 'sin').buf).toEqual([]);
  });

  test('STAT à une variable', () => {
    let s = type(start('STAT'), '1 2 = 4 = 4 = 4 = 5 = 5 = 7 = 9 = ac');
    expect(last(type(s, 'S 1 4 1 ='))).toBe('8');
    expect(last(type(s, 'S 1 4 2 ='))).toBe('5');
    expect(last(type(s, 'S 1 4 3 ='))).toBe('2');
    expect(last(type(s, 'S 1 3 2 ='))).toBe('40');
    expect(last(type(s, 'S 1 6 2 ='))).toBe('9');
    expect(last(type(s, 'S 1 6 4 ='))).toBe('9/2');
    expect(last(type(s, 'S 1 5 1 0 ='))).toBe('1/2');
    expect(last(type(s, '9 S 1 5 4 ='))).toBe('2');
    expect(last(type(s, 'S 1 5 6 . 5 ='))).toBe('5');
    // Effectif : la deuxième colonne compte les répétitions.
    s = type(start('STAT'), '1 3 = up right 4 = ac S 1 4 1 =');
    expect(last(s)).toBe('4');
  });

  test('STAT : régressions, x̂ et ŷ', () => {
    const lin = type(start('STAT'), '2 1 = 2 = 3 = up up up right 2 = 4 = 6 = ac');
    expect(lin.stat.rows).toEqual([[1, 2], [2, 4], [3, 6]]);
    expect(last(type(lin, 'S 1 5 2 ='))).toBe('2');
    expect(last(type(lin, 'S 1 5 3 ='))).toBe('1');
    expect(last(type(lin, '8 S 1 5 4 ='))).toBe('4');
    expect(last(type(lin, '1 0 S 1 5 5 ='))).toBe('20');
    expect(last(type(lin, 'S 1 3 5 ='))).toBe('28');
    [3, 4, 5, 6, 7, 8].forEach((k) => {
      const s = type(lin, `S 1 1 ${k} ac 3 S 1 5 ${k === 3 ? 6 : 5} =`);
      expect(s.err).toBeNull();
      expect(s.res.k).toBe('real');
    });
  });

  test('EQN', () => {
    let s = type(start('EQN'), '1 1 = 1 = 5 = 1 = neg 1 = 1 = =');
    expect(screen(s)).toEqual(['X=', '3']);
    expect(screen(type(s, 'down'))).toEqual(['Y=', '2']);
    s = type(start('EQN'), '2 1=1=1=6= 1= neg 1=0=0= 0=1= neg 1=0= =');
    expect(screen(s)).toEqual(['X=', '2']);
    s = type(start('EQN'), '3 1 = neg 5 = 6 = =');
    expect(screen(s)).toEqual(['X₁=', '2']);
    expect(screen(type(s, '='))).toEqual(['X₂=', '3']);
    expect(screen(type(s, '= ='))).toEqual(['X-Value Min=', '5/2']);
    s = type(start('EQN'), '3 1 = 0 = 1 = =');
    expect(screen(s)).toEqual(['X₁=', 'i']);
    s = type(start('EQN'), '4 1 = neg 6 = 1 1 = neg 6 = =');
    expect([s, type(s, '='), type(s, '= =')].map(last)).toEqual(['1', '2', '3']);
    s = type(start('EQN'), '1 1 = 2 = 1 = 2 = 4 = 2 = =');
    expect(screen(s)[0]).toBe('Math ERROR');
  });

  test('MATRIX', () => {
    // A = 2×2, puis B = 2×2.
    let s = type(start('MATRIX'), '1 5 1 = 2 = 3 = 4 = S 4 1 2 5 5 = 6 = 7 = 8 = ac');
    expect(last(type(s, 'S 4 7 S 4 3 ) ='))).toBe('-2');
    const prod = type(s, 'S 4 3 * S 4 4 =');
    expect(prod.objects.MatAns).toEqual({ m: [[19, 22], [43, 50]] });
    expect(last(prod)).toBe('19');
    expect(last(type(prod, 'right down'))).toBe('50');
    expect(type(s, 'S 4 3 + S 4 4 =').objects.MatAns.m[0]).toEqual([6, 8]);
    expect(type(s, 'S 4 3 - S 4 4 =').objects.MatAns.m[0]).toEqual([-4, -4]);
    expect(type(s, 'S 4 3 inv =').objects.MatAns.m[0]).toEqual([-2, 1]);
    expect(type(s, 'S 4 8 S 4 3 =').objects.MatAns.m).toEqual([[1, 3], [2, 4]]);
    expect(type(s, '3 * S 4 3 =').objects.MatAns.m).toEqual([[3, 6], [9, 12]]);
    expect(type(prod, '* 2 =').objects.MatAns.m[0]).toEqual([38, 44]);
    expect(screen(type(s, 'S 4 5 ='))[0]).toBe('Dimension ERROR');
  });

  test('VECTOR', () => {
    const s = type(start('VECTOR'), '1 1 1 = 2 = 3 = S 5 1 2 1 4 = 5 = 6 = ac');
    expect(last(type(s, 'S 5 3 S 5 7 S 5 4 ='))).toBe('32');
    expect(type(s, 'S 5 3 * S 5 4 =').objects.VctAns).toEqual({ v: [-3, 6, -3] });
    expect(type(s, 'S 5 3 + S 5 4 =').objects.VctAns).toEqual({ v: [5, 7, 9] });
    expect(last(type(s, 'S hyp S 5 3 ='))).toBe('√14');
    expect(type(s, '2 * S 5 3 =').objects.VctAns).toEqual({ v: [2, 4, 6] });
  });

  test('TABLE', () => {
    let s = type(start('TABLE'), 'A close sq = 2 A close = 1 = 3 = 1 =');
    expect(s.scr.rows).toEqual([[1, 1, 2], [2, 4, 4], [3, 9, 6]]);
    expect(last(type(s, 'right down down'))).toBe('9');
    s = type(s, 'ac = ac = 1 = 5 0 = 1 =');
    expect(screen(s)[0]).toBe('Range ERROR');
  });

  test('INEQ : l’écran de la photo', () => {
    let s = type(start('INEQ'), '1 1 1 = 0 = neg 4 = =');
    expect(screen(s)).toEqual(['X<A,B<X', 'X < -2 , 2 < X']);
    s = type(start('INEQ'), '1 2 1 = 0 = neg 4 = =');
    expect(screen(s)[0]).toBe('A<X<B');
    s = type(start('INEQ'), '1 4 1 = 0 = 0 = =');
    expect(screen(s)).toEqual(['X=A', 'X= 0']);
    s = type(start('INEQ'), '1 3 1 = 0 = 0 = =');
    expect(screen(s)).toEqual(['All Real', 'Numbers']);
    s = type(start('INEQ'), '1 2 1 = 0 = 1 = =');
    expect(screen(s)).toEqual(['No-Solution']);
    s = type(start('INEQ'), '2 1 1 = 0 = neg 1 = 0 = =');
    expect(screen(s)[0]).toBe('A<X<B,C<X');
  });

  test('VERIF', () => {
    expect(calc('2 S 6 1 sqrt 4 =', 'VERIF')).toBe('TRUE');
    expect(calc('1 S 6 3 2 =', 'VERIF')).toBe('FALSE');
    expect(calc('1 S 6 4 2 S 6 4 3 =', 'VERIF')).toBe('TRUE');
    expect(calc('1 S 6 2 2 =', 'VERIF')).toBe('TRUE');
    expect(calc('A close sq A calc 9 calc 3 =', 'VERIF')).toBe('TRUE');
    expect(screen(type(start('VERIF'), '1 + 1 ='))[0]).toBe('Syntax ERROR');
  });

  test('DIST : chaque loi', () => {
    const law = (keys) => last(type(start('DIST'), keys));
    expect(law('1 0 = 1 = 0 =')).toBe('0.3989422804');
    expect(law('2 neg 1 = 1 = 1 = 0 =')).toBe('0.6826894921');
    expect(law('3 . 5 = 1 = 3 =')).toBe('3');
    expect(law('4 2 = 4 = . 5 =')).toBe('0.375');
    expect(law('down 1 2 = 4 = . 5 =')).toBe('0.6875');
    expect(law('down 2 0 = 1 =')).toBe('0.3678794412');
    expect(law('down 3 1 = 1 =')).toBe('0.7357588823');
    expect(law('down 4 0 = 1 = 0 =')).toBe('0.5');
    expect(law('down down 1 2 = . 5 =')).toBe('0.25');
    expect(law('down down 2 2 = . 5 =')).toBe('0.75');
    expect(screen(type(start('DIST'), '1 0 = 0 = 0 ='))[0]).toBe('Math ERROR');
  });
});
