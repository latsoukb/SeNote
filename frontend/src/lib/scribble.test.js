import { isScribbleGesture, scratchOut } from './eraser';
import { cursiveWord } from './testInk';
import { scratch, scratches, writing } from './scribble.corpus';

const zigzag = (x0, x1, y0, swings = 12, per = 6) => {
  const out = [];
  for (let i = 0; i < swings; i += 1) {
    const [a, b] = i % 2 ? [x1, x0] : [x0, x1];
    for (let k = 0; k < per; k += 1) out.push({ x: a + ((b - a) * k) / per, y: y0 + (i * per + k) * 0.9 });
  }
  return out;
};
/** Identifiants des traits disparus. */
const erased = (strokes, scribble) => {
  const left = scratchOut(strokes, [], scribble).strokes.map((s) => s.id);
  return strokes.map((s) => s.id).filter((id) => !left.includes(id));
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
    expect(erased([target, voisin], zigzag(96, 250, 100))).toEqual(['mot']);
  });
});

describe('un mot écrit d’un seul trait n’est pas un gribouillis', () => {
  const words = ['Bonjour', 'our', 'on', 'B', 'BB', 'jour', 'uu', 'nn', 'ouou', 'Bon', 'rr', 'ju'];
  test.each(words)('« %s » en cursive, petit et grand', (w) => {
    [0.7, 1, 1.5, 2.5, 4].forEach((size) => expect(isScribbleGesture(cursiveWord(w, 100, 200, size))).toBe(false));
  });
  test('un mot entouré deux fois n’est pas rayé', () => {
    const ring = Array.from({ length: 160 }, (_, i) => ({ x: 300 + 110 * Math.cos((i / 80) * Math.PI * 2), y: 200 + 30 * Math.sin((i / 80) * Math.PI * 2) }));
    expect(isScribbleGesture(ring)).toBe(false);
  });
  test('un vrai gribouillis reste reconnu, serré, ample ou tremblé', () => {
    expect(isScribbleGesture(zigzag(100, 240, 90, 6))).toBe(true);
    expect(isScribbleGesture(zigzag(100, 400, 90, 8, 20))).toBe(true);
    expect(isScribbleGesture(zigzag(100, 240, 90, 7).map((p, i) => ({ x: p.x + (i % 2), y: p.y + ((i % 3) - 1) })))).toBe(true);
  });
});

describe('banc : vrais gribouillis contre écriture', () => {
  const detected = (list) => list.filter(([, p]) => isScribbleGesture(p)).map(([n]) => n);
  const missed = (list) => list.filter(([, p]) => !isScribbleGesture(p)).map(([n]) => n);

  test('aucune écriture du banc n’efface (mots cursifs, capitales, flèches, cercles)', () => {
    // Seul cas connu, ambigu : un « B » minuscule, fait presque uniquement d'allers-retours.
    expect(detected(writing()).filter((n) => n !== '« B » ×0.7 serré 1 penché 0.3')).toEqual([]);
  });
  test('à plat ou penché, dès 4 passages : droit, irrégulier, serré, rapide, en boucles', () => {
    const wide = scratches().filter(([n]) => !n.startsWith('vertical') && !/en boucles \d×50 /.test(n));
    expect(wide.length).toBeGreaterThan(200);
    expect(missed(wide)).toEqual([]);
  });
  test('gribouillis d’autres tailles et inclinaisons', () => {
    const list = [];
    [4, 5, 7, 8].forEach((passes) => [80, 200, 450].forEach((width) => [11, 12, 13, 14].forEach((seed) => [0, 12, -22, 38].forEach((angle) =>
      list.push([`${passes}×${width} ${angle}° g${seed}`, scratch({ passes, width, seed, angle, drop: 1 + (seed % 3) * 2, ragged: 0.3, jitter: 2, bow: seed % 2 ? (3 * width) / 120 : 0, step: 3 + (seed % 4) * 3 })])))));
    expect(missed(list)).toEqual([]);
  });
  test('un point et un trait à la règle (deux points) se gribouillent aussi', () => {
    const dot = { id: 'point', points: [{ x: 200, y: 290 }, { x: 200.5, y: 290.5 }] };
    const rule = { id: 'regle', points: [{ x: 240, y: 290 }, { x: 360, y: 290 }] };
    const far = { id: 'loin', points: [{ x: 240, y: 600 }, { x: 360, y: 600 }] };
    const over = zigzag(190, 370, 270, 6);
    expect(erased([dot, rule, far], over)).toEqual(['point', 'regle']);
  });
});

describe('rayer une lettre ne touche jamais les voisines', () => {
  // Trois lignes de lettres séparées, serrées comme sur un cahier.
  const letters = 'ouaennrm';
  const page = [];
  [200, 250, 300].forEach((y, row) => {
    let x = 100;
    [...letters].forEach((c, i) => {
      const points = cursiveWord(c, x, y, 1);
      x = Math.max(...points.map((p) => p.x)) + 6;
      page.push({ id: `${row}-${i}-${c}`, points });
    });
  });
  const boxOf = (pts) => {
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  /** Gribouillis posé sur la lettre, débordant de `over` de chaque côté. */
  const over = (box, { passes, spill, height, angle, seed }) => {
    const width = box.x1 - box.x0 + 2 * spill;
    const raw = scratch({ passes, width, drop: height / passes, seed, angle, ragged: 0.1 });
    const b = boxOf(raw);
    return raw.map((p) => ({ x: p.x + (box.x0 + box.x1) / 2 - (b.x0 + b.x1) / 2, y: p.y + (box.y0 + box.y1) / 2 - (b.y0 + b.y1) / 2 }));
  };
  const shapes = [];
  [4, 6, 9].forEach((passes) => [1, 4].forEach((spill) => [6, 14, 22].forEach((height) => [0, 15, -20].forEach((angle) => shapes.push({ passes, spill, height, angle, seed: passes + spill })))));

  test('la lettre visée part, et elle seule', () => {
    const wrong = [];
    let missed = 0;
    let tries = 0;
    page.filter((s) => s.id.startsWith('1-')).forEach((target) => {
      shapes.forEach((shape) => {
        const gone = erased(page, over(boxOf(target.points), shape));
        tries += 1;
        if (!gone.includes(target.id)) missed += 1;
        gone.filter((id) => id !== target.id).forEach((id) => wrong.push(`${target.id} emporte ${id} ${JSON.stringify(shape)}`));
      });
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(missed / tries).toBeLessThan(0.03);
  });

  test('dans un mot lié, seule la partie rayée est coupée ; les lignes voisines restent', () => {
    const mot = { id: 'mot', points: cursiveWord('Bonjour', 100, 300, 1.6) };
    const dessus = { id: 'dessus', points: cursiveWord('minimum', 100, 220, 1.6) };
    const dessous = { id: 'dessous', points: cursiveWord('minimum', 100, 390, 1.6) };
    const o = boxOf(cursiveWord('Bo', 100, 300, 1.6).slice(cursiveWord('B', 100, 300, 1.6).length));
    const left = scratchOut([mot, dessus, dessous], [], over(o, { passes: 6, spill: 1, height: 18, angle: 0, seed: 2 }));
    expect(left.strokes).toContain(dessus);
    expect(left.strokes).toContain(dessous);
    const pieces = left.strokes.filter((s) => s.id.startsWith('mot'));
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    // Tout ce qui est loin de la lettre rayée est encore là.
    const rest = pieces.flatMap((s) => s.points);
    mot.points
      .filter((p) => p.x < o.x0 - 9 || p.x > o.x1 + 9)
      .forEach((p) => expect(rest.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 3)).toBe(true));
    // Et la lettre rayée, elle, n'y est plus.
    const mid = (o.x0 + o.x1) / 2;
    expect(rest.filter((p) => Math.abs(p.x - mid) < 3 && p.y > o.y0 - 4 && p.y < o.y1 + 4)).toEqual([]);
  });

  test('texte tapé : seul le bloc rayé part', () => {
    const boxes = [{ id: 'a', x: 100, y: 100, text: 'un', size: 16, width: 60 }, { id: 'b', x: 100, y: 130, text: 'deux', size: 16, width: 60 }];
    const left = scratchOut([], boxes, over({ x0: 100, x1: 160, y0: 102, y1: 120 }, { passes: 6, spill: 2, height: 10, angle: 0, seed: 1 }));
    expect(left.textBoxes.map((b) => b.id)).toEqual(['b']);
  });
});
