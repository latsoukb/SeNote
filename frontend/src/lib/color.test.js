import { hexToHsv, hsvToHex, normalizeHex } from './color';

test('normalise les codes et refuse le reste', () => {
  expect(normalizeHex('#abc')).toBe('#AABBCC');
  expect(normalizeHex(' 2563eb ')).toBe('#2563EB');
  ['', null, undefined, 'bleu', '#12', '#12345', '#1234567', 'cover-blue'].forEach((v) =>
    expect(normalizeHex(v)).toBeNull()
  );
});

test('aller-retour hex → HSV → hex sans dérive', () => {
  ['#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFF700', '#FF00FF', '#00FFFF', '#808080', '#2563EB', '#0F172A', '#744528'].forEach(
    (c) => expect(hsvToHex(hexToHsv(c))).toBe(c)
  );
  for (let i = 0; i < 0xffffff; i += 65537) {
    const c = `#${i.toString(16).padStart(6, '0')}`.toUpperCase();
    expect(hsvToHex(hexToHsv(c))).toBe(c);
  }
});

test('teinte 360 = rouge, code illisible = noir', () => {
  expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe('#FF0000');
  expect(hexToHsv('n’importe quoi')).toEqual({ h: 0, s: 0, v: 0 });
});
