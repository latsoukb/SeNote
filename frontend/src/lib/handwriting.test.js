import { boundsOfStrokes, cleanTranscription, isUnreadable, textBoxForTranscription } from './handwriting';

const stroke = (id, x, y, extra = {}) => ({ id, type: 'pen', thickness: 2, points: [{ x, y }, { x: x + 20, y: y + 10 }], ...extra });

describe('écriture → texte', () => {
  test('étendue des traits', () => {
    const b = boundsOfStrokes([stroke('a', 10, 10), stroke('b', 100, 50)]);
    expect(b.x).toBeLessThan(11);
    expect(b.x + b.w).toBeGreaterThan(119);
  });
  test('nettoyage de la réponse', () => {
    expect(cleanTranscription('```\nBonjour\nle monde\n```')).toBe('Bonjour\nle monde');
    expect(cleanTranscription('« Les forces »')).toBe('Les forces');
    expect(cleanTranscription('**Titre**')).toBe('Titre');
  });
  test('illisible', () => {
    expect(isUnreadable('[illisible]')).toBe(true);
    expect(isUnreadable(' ')).toBe(true);
    expect(isUnreadable('Newton')).toBe(false);
  });
  test('la zone de texte reprend la place et reste dans la page', () => {
    const t = textBoxForTranscription('a\nb', { x: 850, y: 40, w: 200, h: 90 });
    expect(t.x + t.width).toBeLessThanOrEqual(900);
    expect(t.size).toBeGreaterThanOrEqual(16);
    expect(t.text).toBe('a\nb');
  });
});
