import {
  clampMove,
  copySelection,
  deleteSelection,
  lassoSelect,
  moveSelection,
  recolorSelection,
  selectionBounds,
  selectionCount,
  writingStrokes,
} from './lasso';
import { PAGE_W } from './pageDimensions';

const stroke = (id, x, y, extra = {}) => ({ id, type: 'pen', color: '#000', thickness: 2, points: [{ x, y }, { x: x + 40, y: y + 10 }], ...extra });
const square = (x, y, size) => [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }];
const page = () => ({
  strokes: [stroke('a', 110, 110), stroke('b', 130, 150), stroke('far', 600, 600)],
  textBoxes: [{ id: 't', x: 120, y: 200, text: 'Salut', size: 20, width: 200, color: '#000' }],
  images: [{ id: 'i', src: 'ref', x: 220, y: 110, w: 60, h: 60 }],
});
const all = () => lassoSelect(page(), square(80, 80, 250));

test('un trait seul', () => {
  expect(lassoSelect(page(), square(100, 90, 55))).toEqual({ strokes: ['a'], texts: [], images: [] });
});

test('plusieurs traits, un texte et une image', () => {
  expect(all()).toEqual({ strokes: ['a', 'b'], texts: ['t'], images: ['i'] });
});

test('texte seul, image seule', () => {
  expect(lassoSelect(page(), square(110, 190, 80))).toEqual({ strokes: [], texts: ['t'], images: [] });
  expect(lassoSelect(page(), square(215, 105, 75))).toEqual({ strokes: [], texts: [], images: ['i'] });
});

test('sélection vide, contour trop court', () => {
  expect(selectionCount(lassoSelect(page(), square(400, 400, 50)))).toBe(0);
  expect(selectionCount(lassoSelect(page(), [{ x: 0, y: 0 }, { x: 900, y: 900 }]))).toBe(0);
  expect(selectionBounds(page(), { strokes: [], texts: [], images: [] })).toBeNull();
});

test('une longue ligne à peine touchée n’est pas prise', () => {
  const p = { strokes: [{ id: 'l', points: [{ x: 100, y: 100 }, { x: 800, y: 100 }] }] };
  expect(lassoSelect(p, square(80, 80, 120)).strokes).toEqual([]);
  expect(lassoSelect(p, square(80, 80, 500)).strokes).toEqual(['l']);
});

test('déplacer : tout bouge, le reste ne change pas', () => {
  const p = page();
  const patch = moveSelection(p, all(), 10, 20);
  expect(patch.strokes[0].points[0]).toEqual({ x: 120, y: 130 });
  expect(patch.strokes[2]).toBe(p.strokes[2]);
  expect(patch.textBoxes[0]).toMatchObject({ x: 130, y: 220 });
  expect(patch.images[0]).toMatchObject({ x: 230, y: 130 });
});

test('déplacer une forme nette déplace sa forme', () => {
  const p = { strokes: [{ id: 'c', shape: { type: 'circle', cx: 100, cy: 100, r: 20, rx: 20, ry: 20 }, points: [{ x: 100, y: 80 }] }] };
  const patch = moveSelection(p, { strokes: ['c'], texts: [], images: [] }, 5, 7);
  expect(patch.strokes[0].shape).toMatchObject({ cx: 105, cy: 107 });
});

test('déplacer : borné à la page', () => {
  expect(clampMove({ x: 100, y: 100, w: 50, h: 50 }, -500, 0).dx).toBe(-100);
  expect(clampMove({ x: 100, y: 100, w: 50, h: 50 }, 5000, 0).dx).toBe(PAGE_W - 150);
  expect(clampMove({ x: -4, y: 0, w: 50, h: 50 }, 0, 0)).toEqual({ dx: 0, dy: 0 });
});

test('supprimer', () => {
  const patch = deleteSelection(page(), all());
  expect(patch.strokes.map((s) => s.id)).toEqual(['far']);
  expect(patch.textBoxes).toEqual([]);
  expect(patch.images).toEqual([]);
});

test('couleur : traits et textes, pas les images', () => {
  const patch = recolorSelection(page(), all(), '#f00');
  expect(patch.strokes.map((s) => s.color)).toEqual(['#f00', '#f00', '#000']);
  expect(patch.textBoxes[0].color).toBe('#f00');
  expect(patch.images).toBeUndefined();
});

test('copier : doublons décalés, nouveaux identifiants, sélectionnés', () => {
  const p = page();
  const { patch, selection } = copySelection(p, all());
  expect(patch.strokes).toHaveLength(5);
  expect(patch.textBoxes).toHaveLength(2);
  expect(patch.images).toHaveLength(2);
  expect(selection.strokes).toHaveLength(2);
  expect(selection.strokes).not.toContain('a');
  expect(patch.strokes[3].points[0]).toEqual({ x: 134, y: 134 });
});

test('transcrire : ni surligneur ni forme', () => {
  const p = { strokes: [stroke('a', 1, 1), stroke('h', 1, 1, { type: 'highlighter' }), stroke('s', 1, 1, { shape: { type: 'line' } })] };
  expect(writingStrokes(p, { strokes: ['a', 'h', 's'], texts: [], images: [] }).map((s) => s.id)).toEqual(['a']);
});
