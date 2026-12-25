import { recognizeShape } from './shapeRecognizer';
import { getShapeHandles, moveStroke, shapeToPoints, updateShapeFromHandle } from './shapeGeometry';
import { shapeToSvgPath } from './strokeSvg';

const rng = (seed) => {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
};
/** Tremblement de main : une lente ondulation, plus un bruit de capteur. */
const hand = (pts, amp = 5, seed = 7) => {
  const r = rng(seed);
  const phase = r() * 6;
  return pts.map((p, i) => ({ x: p.x + Math.sin(i / 9 + phase) * amp * 0.5 + r() * amp * 0.5, y: p.y + Math.cos(i / 11 + phase) * amp * 0.5 + r() * amp * 0.5 }));
};
const through = (v, per = 24) => {
  const out = [];
  for (let i = 1; i < v.length; i += 1) for (let k = 0; k < per; k += 1) out.push({ x: v[i - 1].x + ((v[i].x - v[i - 1].x) * k) / per, y: v[i - 1].y + ((v[i].y - v[i - 1].y) * k) / per });
  out.push(v[v.length - 1]);
  return out;
};
const P = (x, y) => ({ x, y });
/** Contour fermé commencé au milieu du premier côté, comme on le fait souvent. */
const closedPoly = (v, start = 0.4) => {
  const a = v[0];
  const b = v[1];
  const m = P(a.x + (b.x - a.x) * start, a.y + (b.y - a.y) * start);
  return through([m, ...v.slice(1), v[0], m]);
};
const ellipse = (cx, cy, rx, ry, from = 0, turn = 6.4) => Array.from({ length: 90 }, (_, i) => P(cx + rx * Math.cos(from + (i / 89) * turn), cy + ry * Math.sin(from + (i / 89) * turn)));
const roundedRect = (x, y, w, h, r) => {
  const corner = (cx, cy, a0) => Array.from({ length: 9 }, (_, i) => P(cx + r * Math.cos(a0 + (i / 8) * (Math.PI / 2)), cy + r * Math.sin(a0 + (i / 8) * (Math.PI / 2))));
  const v = [P(x + w / 2, y), ...corner(x + w - r, y + r, -Math.PI / 2), ...corner(x + w - r, y + h - r, 0), ...corner(x + r, y + h - r, Math.PI / 2), ...corner(x + r, y + r, Math.PI), P(x + w / 2, y)];
  return through(v, 6);
};
const ring = (cx, cy, r, k, phase = -Math.PI / 2) => Array.from({ length: k }, (_, i) => P(cx + r * Math.cos(phase + (i * 2 * Math.PI) / k), cy + r * Math.sin(phase + (i * 2 * Math.PI) / k)));
const starOutline = (cx, cy, R) => {
  const o = ring(cx, cy, R, 5);
  const n = ring(cx, cy, R * 0.42, 5, -Math.PI / 2 + Math.PI / 5);
  const v = o.flatMap((p, i) => [p, n[i]]);
  return through([...v, v[0]], 12);
};
const pentagram = (cx, cy, R) => {
  const o = ring(cx, cy, R, 5);
  return through([0, 2, 4, 1, 3, 0].map((i) => o[i]), 24);
};
const heart = (cx, cy, s) =>
  Array.from({ length: 91 }, (_, i) => {
    const t = (i / 90) * Math.PI * 2 + Math.PI; // départ dans le creux du haut
    return P(cx + s * 16 * Math.sin(t) ** 3, cy - s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)));
  });
const lineAt = (deg, len = 300) => through([P(200, 300), P(200 + len * Math.cos((deg * Math.PI) / 180), 300 + len * Math.sin((deg * Math.PI) / 180))], 50);
const arrowStroke = (deg, style) => {
  const u = P(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));
  const a = P(200, 400);
  const tip = P(a.x + u.x * 260, a.y + u.y * 260);
  const wing = (side) => P(tip.x - u.x * 50 - u.y * 35 * side, tip.y - u.y * 50 + u.x * 35 * side);
  return through(style === 'triangle' ? [a, tip, wing(1), wing(-1), tip] : [a, tip, wing(1), tip, wing(-1)], 20);
};

const SEEDS = [1, 7, 23, 99, 1234];
const every = (name, stroke, kind, amp = 5) =>
  test(name, () => {
    SEEDS.forEach((seed) => expect([seed, recognizeShape(hand(stroke, amp, seed))?.kind]).toEqual([seed, kind]));
  });

describe('formes automatiques : reconnaissance', () => {
  every('ligne', lineAt(33), 'line');
  every('flèche (ailes reprises à la pointe)', arrowStroke(0), 'arrow', 3);
  every('flèche (pointe en triangle)', arrowStroke(-30, 'triangle'), 'arrow', 3);
  every('cercle', ellipse(300, 300, 100, 100), 'circle');
  every('petit cercle', ellipse(300, 300, 45, 45, 2), 'circle', 3);
  every('ellipse', ellipse(300, 300, 160, 80, 1), 'ellipse');
  every('ellipse debout', ellipse(300, 300, 70, 130, 4), 'ellipse');
  every('carré', closedPoly([P(200, 200), P(400, 200), P(400, 400), P(200, 400)]), 'rect');
  every('rectangle', closedPoly([P(200, 200), P(520, 200), P(520, 340), P(200, 340)]), 'rect');
  every('rectangle aux coins arrondis', roundedRect(200, 200, 300, 180, 40), 'rect', 3);
  every('carré aux coins très arrondis', roundedRect(200, 200, 220, 220, 55), 'rect', 3);
  every('triangle', closedPoly([P(300, 180), P(440, 400), P(170, 400)]), 'triangle');
  every('triangle rectangle', closedPoly([P(200, 200), P(450, 400), P(200, 400)]), 'triangle');
  every('losange', closedPoly([P(300, 180), P(400, 320), P(300, 460), P(200, 320)]), 'diamond');
  every('pentagone', closedPoly(ring(350, 350, 130, 5)), 'pentagon', 4);
  every('étoile par son contour', starOutline(350, 350, 140), 'star', 3);
  every('étoile d’un trait croisé', pentagram(350, 350, 140), 'star', 4);
  every('cœur', heart(300, 300, 7), 'heart', 4);

  every('petit carré (1,5 cm)', closedPoly([P(200, 200), P(265, 200), P(265, 265), P(200, 265)]), 'rect', 2);
  every('petit triangle', closedPoly([P(232, 200), P(265, 260), P(200, 260)]), 'triangle', 2);
  every('petit cercle (1,4 cm)', ellipse(300, 300, 30, 30), 'circle', 2);
  every('petite ligne', lineAt(33, 60), 'line', 2);

  test('écriture et petits tracés : jamais redressés', () => {
    const w = Array.from({ length: 80 }, (_, i) => P(100 + i * 3, 200 + Math.sin(i * 0.9) * 14 + (i % 7)));
    expect(recognizeShape(w)).toBeNull();
    expect(recognizeShape(ellipse(50, 50, 12, 12))).toBeNull();
    expect(recognizeShape(through([P(100, 100), P(300, 100), P(300, 300)], 30))).toBeNull(); // un angle
  });
});

describe('formes automatiques : forme redressée', () => {
  const snapped = (deg) => {
    const { shape } = recognizeShape(hand(lineAt(deg), 3));
    return (Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1) * 180) / Math.PI;
  };
  test('presque horizontal : 0°', () => [3, -5, 7, 177].forEach((d) => expect(Math.abs(Math.sin((snapped(d) * Math.PI) / 180))).toBeCloseTo(0, 6)));
  test('presque vertical : 90°', () => [87, 95, -84].forEach((d) => expect(Math.abs(Math.cos((snapped(d) * Math.PI) / 180))).toBeCloseTo(0, 6)));
  test('oblique flagrant : gardé', () => [18, 30, 45, 70, -25].forEach((d) => expect(Math.abs(snapped(d) - d)).toBeLessThan(2)));

  test('coins arrondis : le rectangle retrouve ses côtés et des coins nets', () => {
    const { shape, points } = recognizeShape(hand(roundedRect(200, 200, 300, 180, 40), 3));
    expect(Math.abs(shape.x - 200)).toBeLessThan(8);
    expect(Math.abs(shape.w - 300)).toBeLessThan(12);
    expect(Math.abs(shape.h - 180)).toBeLessThan(12);
    expect(shapeToSvgPath(shape)).not.toContain('Q');
    expect(points.length).toBeGreaterThan(100); // la gomme attrape aussi le milieu d'un côté
  });
  test('carré : côtés égaux', () => {
    const { shape } = recognizeShape(hand(closedPoly([P(200, 200), P(408, 200), P(408, 392), P(200, 392)]), 4));
    expect(shape.w).toBeCloseTo(shape.h, 6);
  });
});

describe('formes automatiques : réajuster chaque point', () => {
  const samples = {
    line: lineAt(30),
    arrow: arrowStroke(20),
    circle: ellipse(300, 300, 100, 100),
    rect: closedPoly([P(200, 200), P(520, 200), P(520, 340), P(200, 340)]),
    triangle: closedPoly([P(300, 180), P(440, 400), P(170, 400)]),
    diamond: closedPoly([P(300, 180), P(400, 320), P(300, 460), P(200, 320)]),
    pentagon: closedPoly(ring(350, 350, 130, 5)),
    star: starOutline(350, 350, 140),
    heart: heart(300, 300, 7),
  };
  const counts = { line: 2, arrow: 2, circle: 4, rect: 4, triangle: 3, diamond: 4, pentagon: 5, star: 10, heart: 4 };

  Object.entries(samples).forEach(([name, stroke]) => {
    test(name, () => {
      const { shape } = recognizeShape(hand(stroke, 3));
      const handles = getShapeHandles(shape);
      expect(handles).toHaveLength(counts[name]);
      handles.forEach((h) => {
        // Vers l'extérieur, pour les côtés des cercles, rectangles et cœurs.
        const to = { x: h.x + (h.id.includes('l') ? -40 : 40), y: h.y + (h.id.startsWith('t') ? -40 : 40) };
        const next = updateShapeFromHandle(shape, h.id, to);
        const moved = getShapeHandles(next).find((g) => g.id === h.id);
        const onAxis = ['t', 'b'].includes(h.id) ? Math.abs(moved.y - to.y) : ['l', 'r'].includes(h.id) ? Math.abs(moved.x - to.x) : Math.hypot(moved.x - to.x, moved.y - to.y);
        expect(onAxis).toBeLessThan(0.01);
        expect(shapeToPoints(next).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
        expect(shapeToSvgPath(next)).not.toMatch(/NaN|undefined/);
      });
      const shifted = moveStroke({ shape, points: shapeToPoints(shape) }, 10, 20);
      expect(shifted.points[0].x).toBeCloseTo(shapeToPoints(shape)[0].x + 10, 6);
      expect(shifted.points[0].y).toBeCloseTo(shapeToPoints(shape)[0].y + 20, 6);
    });
  });
});
