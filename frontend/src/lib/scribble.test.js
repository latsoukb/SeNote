import { isScribbleGesture, strokesUnderScribble } from './eraser';

const zigzag = (x0, x1, y0, swings = 12, per = 6) => {
  const out = [];
  for (let i = 0; i < swings; i += 1) {
    const [a, b] = i % 2 ? [x1, x0] : [x0, x1];
    for (let k = 0; k < per; k += 1) out.push({ x: a + ((b - a) * k) / per, y: y0 + (i * per + k) * 0.9 });
  }
  return out;
};
const word = (x0, y0) => Array.from({ length: 70 }, (_, i) => ({ x: x0 + i * 2, y: y0 + Math.sin(i / 3) * 9 }));

describe('gribouiller pour effacer', () => {
  test('un zigzag serré est reconnu, une ligne ou un mot ne le sont pas', () => {
    expect(isScribbleGesture(zigzag(100, 240, 90))).toBe(true);
    expect(isScribbleGesture(word(100, 100))).toBe(false);
  });
  test('seuls les traits réellement couverts disparaissent, pas les voisins', () => {
    const target = { id: 'mot', points: word(100, 120) };
    const voisin = { id: 'voisin', points: word(100, 260) };
    const hit = strokesUnderScribble([target, voisin], zigzag(96, 250, 100), 14).map((s) => s.id);
    expect(hit).toEqual(['mot']);
  });
});
