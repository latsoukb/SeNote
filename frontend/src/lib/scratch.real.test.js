import { isCrossOut, isScribbleGesture, scratchOut } from './eraser';
import real from './scratch.real.json';

/** Tracés d'une vraie tablette (stylet) : 10 « Bonjour » raturés, puis deux lignes d'écriture. */
const stroke = (id, pts) => ({ id, points: pts.map(([x, y]) => ({ x, y })) });
const words = real.mots.map((p, i) => stroke(i, p));
const scratches = real.ratures.map((p, i) => stroke(i, p).points);
/** Traits de chaque mot, dans l'ordre des ratures. */
const WORDS = [[0, 1], [4, 5], [2, 3], [6, 7], [8, 9], [10, 11], [12, 13], [14, 15], [16, 17, 18], [19, 20, 21, 22, 23]];

/** Ce que fait la page quand le stylet se lève. */
const draw = (strokes, points) => {
  if (isScribbleGesture(points) || isCrossOut(points, strokes)) {
    const left = scratchOut(strokes, [], points);
    if (left.changed) return left.strokes;
  }
  return null;
};

test.each(WORDS.map((ids, k) => [k, ids]))('rature %i : son mot part en entier, et lui seul', (k, ids) => {
  const after = draw(words, scratches[k]);
  expect(after).not.toBeNull();
  expect(words.filter((w) => !after.includes(w)).map((w) => w.id)).toEqual([...ids].sort((a, b) => a - b));
  // Aucun morceau neuf : rien n'a été seulement coupé.
  expect(after.every((w) => words.includes(w))).toBe(true);
});

test('les 10 à la suite, comme sur la tablette : la page finit vide', () => {
  expect(scratches.reduce((page, s) => draw(page, s) || page, words)).toEqual([]);
});

test('les lignes écrites normalement restent toutes', () => {
  let page = [];
  real.ecriture.forEach((points, i) => {
    const s = stroke(`e${i}`, points);
    expect(draw(page, s.points)).toBeNull();
    page = [...page, s];
  });
});
