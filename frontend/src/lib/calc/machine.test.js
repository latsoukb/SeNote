import { renderLcd } from './lcd';
import { calc, last, screen, start, type } from './testKeys';

describe('mode COMP', () => {
  test.each([
    ['1+2=', '3'],
    ['1 / 3 =', '1/3'],
    ['1 / 3 = sd', '0.3333333333'],
    ['1 / 3 = sd sd', '1/3'],
    ['1/3 S eq', '0.3333333333'],
    ['neg 2 sq =', '-4'],
    ['7 frac 3 =', '7/3'],
    ['7 frac 3 = S sd', '2 1/3'],
    ['1 frac 2 frac 3 =', '3/2'],
    ['S frac 1 right 2 right 3 = S sd', '1 2/3'],
    ['S frac 1 right 2 right 3 =', '5/3'],
    ['1 frac 3 sq =', '1/9'],
    ['sqrt 1 2 =', '2√3'],
    ['sqrt 3 right frac 2 =', '√3/2'],
    ['S sqrt 2 7 =', '3'],
    ['S pow 3 right 6 4 =', '4'],
    ['2 pow 1 0 =', '1024'],
    ['2 pow neg 1 =', '1/2'],
    ['5 S sq =', '125'],
    ['5 S inv =', '120'],
    ['4 inv =', '1/4'],
    ['sin 3 0 =', '1/2'],
    ['cos 6 0 =', '1/2'],
    ['tan 4 5 =', '1'],
    ['S sin . 5 =', '30'],
    ['S cos . 5 =', '60'],
    ['S tan 1 =', '45'],
    ['log 1 0 0 0 =', '3'],
    ['S log 3 =', '1000'],
    ['ln A exp10 =', '1'],
    ['S ln 0 =', '1'],
    ['logab 2 right 8 =', '3'],
    ['S hyp neg 5 =', '5'],
    ['hyp 1 1 = sd', '1.175201194'],
    ['hyp 7 5 =', '24'],
    ['hyp 8 1 . 5 =', '1/2'],
    ['5 S mul 2 =', '20'],
    ['5 S div 2 =', '10'],
    ['A mul 1 2 S close 1 8 =', '6'],
    ['A div 4 S close 6 =', '12'],
    ['A add neg 1 . 5 =', '-1'],
    ['A sub neg 1 . 5 =', '-2'],
    ['2 0 S open =', '1/5'],
    ['1 exp10 3 =', '1000'],
    ['1 . 5 exp10 neg 1 2 =', '1.5×10⁻¹²'],
    ['S dot =', '1/2'],
    ['A dot 1 S close 6 =', '4'],
    ['integ A close sq right 0 right 3 =', '9'],
    ['S integ A close sq right 3 =', '6'],
    ['S logab A close right 1 right 1 0 =', '55'],
    ['A logab A close right 1 right 5 =', '120'],
    ['0 . 1 A sqrt 6 =', '1/6'],
    ['0 . A sqrt 3 A sqrt + 1 =', '4/3'],
    ['2 dms 3 0 dms = dms', "2°30'0\""],
    ['1 8 0 S ans 1 =', '180'],
    ['S 7 2 8 =', '299792458'],
    ['1 0 S 8 0 1 =', '127/5'],
    ['3 6 0 = S dms', '2³×3²×5'],
    ['3 6 0 S dms', '2³×3²×5'],
    ['1 2 3 4 5 = eng', '12.345×10³'],
    ['1 2 3 4 5 = eng eng', '12345'],
    ['1 2 3 4 5 = S eng', '0.012345×10⁶'],
    ['1 / 0 =', '[◄][►]:Goto'],
  ])('%s → %s', (keys, want) => {
    expect(calc(keys)).toBe(want);
  });

  test('radians : multiples de π exacts', () => {
    expect(calc('S sin 1 =', 'COMP', { unit: 'RAD' })).toBe('π/2');
    expect(calc('S exp10 = sd', 'COMP')).toBe('3.141592654');
    expect(calc('sin S exp10 / 6 =', 'COMP', { unit: 'RAD' })).toBe('1/2');
    expect(calc('1 8 0 S ans 1 =', 'COMP', { unit: 'RAD' })).toBe('π');
  });

  test('Pol et Rec affichent et mémorisent deux valeurs', () => {
    const s = type(start(), 'S add 3 S close 4 =');
    expect(screen(s).slice(1)).toEqual(['r= 5', 'θ= 53.13010235']);
    expect(s.vars.X).toBe(5);
    expect(screen(type(start(), 'S sub 2 S close 3 0 =')).slice(1)).toEqual(['X= √3', 'Y= 1']);
  });

  test('÷R : quotient et reste', () => {
    expect(screen(type(start(), '1 7 A frac 5 =')).slice(1)).toEqual(['Q= 3', 'R= 2']);
  });

  test('Ans, PreAns et enchaînement', () => {
    expect(calc('3 = * 2 =')).toBe('6');
    expect(calc('3 = 5 = A ans =')).toBe('3');
    expect(calc('7 = ans + 1 =')).toBe('8');
  });

  test('STO, RCL, M+, M−', () => {
    const s = type(start(), '1 2 S rcl neg');
    expect(s.vars.A).toBe(12);
    expect(screen(s)[1]).toBe('12');
    expect(calc('1 2 S rcl neg ac A neg + 1 =')).toBe('13');
    expect(calc('9 S rcl close ac rcl close')).toBe('9');
    const m = type(start(), '5 mplus 3 mplus 2 S mplus');
    expect(m.vars.M).toBe(6);
    expect(renderLcd(m).status.M).toBe(true);
    expect(calc('5 mplus rcl mplus')).toBe('5');
  });

  test('MODE abandonne un RCL en attente', () => {
    expect(type(start('STAT'), 'rcl mode 1 5').buf).toEqual(['5']);
  });

  test('MODE fonctionne aussi depuis un message d’erreur', () => {
    expect(type(start(), '1/0= mode 2').mode).toBe('CMPLX');
    expect(type(start(), '1/0= S mode 4').unit).toBe('RAD');
  });

  test('CALC demande chaque variable, « = » recommence', () => {
    let s = type(start(), 'A close sq + A sd calc');
    expect(screen(s)[0]).toBe('X?');
    s = type(s, '3 =');
    expect(screen(s)[0]).toBe('Y?');
    s = type(s, '4 =');
    expect(last(s)).toBe('13');
    s = type(s, '=');
    expect(screen(s)).toEqual(['X?', '3']);
  });

  test('SOLVE', () => {
    let s = type(start(), 'A close sq A calc 2 S calc 1 = ');
    expect(screen(s).slice(1)).toEqual(['X= √2', 'L-R= 0']);
    s = type(start(), 'A close sq + 1 S calc =');
    expect(screen(s)[0]).toBe("Can't Solve");
    expect(screen(type(start(), '2 + 1 S calc'))[0]).toBe('Variable ERROR');
  });

  test('instructions séparées par « : »', () => {
    let s = type(start(), '1 + 1 A integ ans * 5 =');
    expect(last(s)).toBe('2');
    expect(renderLcd(s).status.note).toBe('Disp');
    s = type(s, '=');
    expect(last(s)).toBe('10');
  });

  test('curseur, DEL, INS et historique', () => {
    expect(calc('1 2 3 left del =')).toBe('13');
    expect(calc('1 2 3 left left S del 9 =')).toBe('193');
    const s = type(start(), '1+1= 2+2= up');
    expect(screen(s)).toEqual(['1+1']);
    expect(last(type(s, 'down ='))).toBe('4');
    expect(last(type(start(), '1/0= right')).trim()).toBe('1÷0');
  });

  test('RAD, Fix, Sci, Norm, ab/c, Gra par SETUP', () => {
    expect(type(start(), 'S mode 4').unit).toBe('RAD');
    expect(type(start(), 'S mode 5').unit).toBe('GRAD');
    expect(calc('S mode 6 3 2 / 3 =')).toBe('0.667');
    expect(calc('S mode 7 3 1 2 3 4 5 =')).toBe('1.23×10⁴');
    expect(calc('S mode 8 1 1 / 2 0 0 = sd')).toBe('5×10⁻³');
    expect(calc('S mode down 1 7 / 3 =')).toBe('2 1/3');
    expect(calc('S mode down 3 1 2 3 4 5 =')).toBe('12.345×10³');
    expect(calc('S mode down 4 1 . 5 =')).toBe("1°30'0\"");
    expect(calc('S mode 2 1 / 4 =')).toBe('0.25');
    expect(type(start(), 'S mode down 5 3').shell).toBe('rose');
  });

  test('Rnd suit le réglage Fix', () => {
    expect(calc('S mode 6 2 S 0 2 / 3 ) * 3 =')).toBe('2.01');
  });

  test('CLR remet les réglages et la mémoire', () => {
    const s = type(start('COMP', { unit: 'RAD' }), '5 S rcl neg ac S 9 3 =');
    expect(s.unit).toBe('DEG');
    expect(s.vars.A).toBe(0);
    expect(type(start(), '5 S rcl neg ac S 9 2 ac').vars.A).toBe(5);
  });

  test('OFF éteint, ON rallume ; les autres touches restent sans effet', () => {
    const off = type(start(), '1 2 S ac');
    expect(off.off).toBe(true);
    expect(renderLcd(off).on.some(Boolean)).toBe(false);
    expect(type(off, '5 =')).toBe(off);
    expect(type(off, 'on').off).toBe(false);
  });
});

test('∫ dans ∫ est refusé, sans bloquer', () => {
  expect(screen(type(start(), 'integ integ A close right 0 right 1 right right 0 right 1 ='))[0]).toBe('Syntax ERROR');
});
