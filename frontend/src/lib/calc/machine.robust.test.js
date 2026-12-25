import { KEYS, readable } from './keys';
import { renderLcd } from './lcd';
import { GLYPHS } from './lcdFont';
import { press, prefsOf } from './machine';
import { CONSTANTS_LIST, CONVERSIONS_LIST } from './tables';
import { random, start, type } from './testKeys';

describe('solidité', () => {
  const MODES = ['COMP', 'CMPLX', 'STAT', 'BASE', 'EQN', 'MATRIX', 'TABLE', 'VECTOR', 'INEQ', 'VERIF', 'DIST'];

  test('chaque touche, seule, avec SHIFT et avec ALPHA, dans chaque mode : écran toujours lisible', () => {
    MODES.forEach((mode) => {
      Object.keys(KEYS).forEach((id) => {
        ['', 'shift', 'alpha'].forEach((mod) => {
          ['', '1', '1 =', '1 = 1 =', '1 / 0 ='].forEach((before) => {
            let s = before ? type(start(mode), before) : start(mode);
            if (mod) s = press(s, mod);
            s = press(s, id, { random });
            expect(() => renderLcd(s)).not.toThrow();
          });
        });
      });
    });
  });

  test('2000 touches au hasard par mode, sans exception', () => {
    let seed = 7;
    const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const ids = Object.keys(KEYS).filter((k) => k !== 'mode');
    MODES.forEach((mode) => {
      let s = start(mode);
      for (let n = 0; n < 2000; n += 1) {
        s = press(s, ids[Math.floor(next() * ids.length)], { random: next });
        if (s.off) s = press(s, 'on');
        renderLcd(s);
      }
    });
  });

  test('chaque caractère affichable a un dessin', () => {
    const texts = [...CONSTANTS_LIST.map((c) => c.symbol), ...CONVERSIONS_LIST];
    texts.forEach((t) => [...t].forEach((ch) => expect([t, ch in GLYPHS]).toEqual([t, true])));
  });

  test('les 40 conversions reviennent au point de départ', () => {
    for (let k = 1; k < 40; k += 2) {
      const two = (n) => String(n).padStart(2, '0').split('').join(' ');
      const s = type(start(), `7 S 8 ${two(k)} S 8 ${two(k + 1)} =`);
      expect(s.res.v).toBeCloseTo(7, 9);
    }
  });

  test('préférences conservées', () => {
    const s = type(start(), 'S mode 4 mode 4');
    expect(prefsOf(s)).toMatchObject({ unit: 'RAD', mode: 'BASE', palette: 'noir' });
    expect(readable('\uE001')).toBe('x̄');
  });
});
