import { recognizeShape } from './shapeRecognizer';

const jitter = (pts, amp, seed = 7) => {
  let s = seed;
  const r = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
  return pts.map((p) => ({ x: p.x + r() * amp, y: p.y + r() * amp }));
};
const circle = (cx, cy, r, n = 60) => Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((i / n) * 6.5), y: cy + r * Math.sin((i / n) * 6.5) }));
const poly = (v, per = 14) => {
  const out = [];
  v.forEach((a, i) => {
    const b = v[(i + 1) % v.length];
    for (let k = 0; k < per; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / per, y: a.y + ((b.y - a.y) * k) / per });
  });
  out.push({ ...v[0] });
  return out;
};
const heart = (cx, cy, s, n = 90) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * Math.PI * 2 + Math.PI; // départ dans le creux du haut
    return { x: cx + s * 16 * Math.sin(t) ** 3, y: cy - s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) };
  });

describe('formes automatiques', () => {
  test('cercle', () => {
    expect(recognizeShape(jitter(circle(300, 300, 90), 5))?.kind).toBe('circle');
  });
  test('cœur (et pas un cercle)', () => {
    expect(recognizeShape(jitter(heart(300, 300, 7), 4))?.kind).toBe('heart');
  });
  test('losange', () => {
    const d = [{ x: 300, y: 200 }, { x: 400, y: 300 }, { x: 300, y: 400 }, { x: 200, y: 300 }];
    expect(recognizeShape(jitter(poly(d), 4))?.kind).toBe('diamond');
  });
  test('rectangle droit : pas un losange', () => {
    const r = [{ x: 200, y: 200 }, { x: 420, y: 200 }, { x: 420, y: 330 }, { x: 200, y: 330 }];
    expect(recognizeShape(jitter(poly(r), 4))?.kind).toBe('rect');
  });
  test('ligne droite', () => {
    const l = Array.from({ length: 40 }, (_, i) => ({ x: 100 + i * 8, y: 200 + (i % 2) }));
    expect(recognizeShape(l)?.kind).toBe('line');
  });
  test('écriture : jamais redressée', () => {
    const w = Array.from({ length: 80 }, (_, i) => ({ x: 100 + i * 3, y: 200 + Math.sin(i * 0.9) * 14 + (i % 7) }));
    expect(recognizeShape(w)).toBeNull();
  });
  test('petit tracé : ignoré', () => {
    expect(recognizeShape(circle(50, 50, 12))).toBeNull();
  });
});
