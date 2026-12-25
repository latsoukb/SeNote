import { editWordBox, layoutTranscription, scaleWordBox, segmentLines } from './handwritingLayout';
import { promptFor } from './handwriting';
import { lassoSelect, moveSelection, recolorSelection } from './lasso';

// Un « mot » : des lettres jointives entre x et x+w ; `top`..`base` = hauteur d'x (ou de capitale).
const word = (x, w, top, base, color = '#000') => [
  { id: `s${x}-${top}`, type: 'pen', color, thickness: 2, points: [{ x, y: base }, { x: x + w / 2, y: top }, { x: x + w, y: base }] },
];

describe('transcription fidèle', () => {
  test('un mot : place, ligne de base, taille et couleur', () => {
    const t = layoutTranscription('mon', word(100, 90, 200, 227, '#f00'));
    const w = t.words[0];
    expect(Math.round(t.x + w.dx)).toBeCloseTo(100, -1);
    expect(t.y + w.by).toBeCloseTo(227, -1);
    expect(w.size).toBeGreaterThan(45); // 27 px de hauteur d'x ≈ corps 51
    expect(w.size).toBeLessThan(62);
    expect(w.color).toBe('#f00');
  });

  test('phrase longue : une seule ligne, même si la réponse en compte deux', () => {
    const strokes = [0, 1, 2, 3, 4, 5].flatMap((i) => word(40 + i * 130, 100, 100, 130));
    const t = layoutTranscription('un deux trois\nquatre cinq six', strokes);
    expect(t.text).toBe('un deux trois quatre cinq six');
    expect(t.words.map((w) => Math.round(t.x + w.dx))).toEqual([40, 170, 300, 430, 560, 690].map((v) => expect.closeTo(v, -1)));
  });

  test('deux lignes : deux lignes, chacune à sa hauteur ; le point du i ne crée pas de ligne', () => {
    const strokes = [...word(50, 100, 100, 130), ...word(50, 100, 180, 210), { id: 'dot', type: 'pen', color: '#000', points: [{ x: 90, y: 88 }, { x: 91, y: 89 }] }];
    expect(segmentLines(strokes)).toHaveLength(2);
    const t = layoutTranscription('ami\nrue', strokes);
    expect(t.text).toBe('ami\nrue');
    expect(t.words[1].by - t.words[0].by).toBeCloseTo(80, -1);
  });

  test('deux couleurs et deux tailles : fidèles par mot', () => {
    const strokes = [...word(40, 80, 100, 127, '#f00'), ...word(160, 200, 73, 127, '#00f')];
    const t = layoutTranscription('mon car', strokes);
    expect(t.words.map((w) => w.color)).toEqual(['#f00', '#00f']);
    expect(t.words[1].size / t.words[0].size).toBeGreaterThan(1.6);
    expect(Math.abs(t.words[1].by - t.words[0].by)).toBeLessThan(2);
  });

  test('mots liés (aucun blanc) : répartis sur la ligne', () => {
    const t = layoutTranscription('ab cd', word(40, 300, 100, 130));
    expect(t.words).toHaveLength(2);
    expect(t.words[1].dx).toBeGreaterThan(t.words[0].dx);
  });

  test('déplacer, redimensionner, recolorer, corriger', () => {
    const box = { id: 't1', ...layoutTranscription('mon car', [...word(40, 80, 100, 127, '#f00'), ...word(160, 80, 100, 127, '#00f')]) };
    const page = { textBoxes: [box], strokes: [], images: [] };
    const sel = lassoSelect(page, [{ x: 0, y: 0 }, { x: 900, y: 0 }, { x: 900, y: 900 }, { x: 0, y: 900 }]);
    expect(sel.texts).toEqual(['t1']);
    expect(moveSelection(page, sel, 10, 5).textBoxes[0].x).toBe(box.x + 10);
    expect(recolorSelection(page, sel, '#0f0').textBoxes[0].words.every((w) => w.color === '#0f0')).toBe(true);
    const big = scaleWordBox(box, 2);
    expect(big.words[1].dx).toBeCloseTo(box.words[1].dx * 2);
    expect(big.words[1].size).toBeCloseTo(box.words[1].size * 2);
    expect(editWordBox(box, 'ton car').words.map((w) => w.t)).toEqual(['ton', 'car']);
    expect(editWordBox(box, 'un autre texte')).toMatchObject({ words: undefined, nowrap: true });
  });

  test('la demande à SeNia suit le nombre de lignes écrites', () => {
    expect(promptFor(1)).toMatch(/une seule ligne/);
    expect(promptFor(3)).toMatch(/exactement 3 lignes/);
  });
});
