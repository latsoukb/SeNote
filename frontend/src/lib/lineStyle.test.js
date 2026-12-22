import { dashPattern, isLineStyle, lineWidthOf, LINE_STYLES } from './lineStyle';
import { eraseStrokes } from './eraser';
import { coverColor } from '../components/library/Covers';
import { drawStroke } from './strokeRenderer';

const line = { id: 's1', type: 'pen', color: '#000', thickness: 2, dash: 'dashed', points: Array.from({ length: 21 }, (_, i) => ({ x: i * 10, y: 0 })) };

test('continu, ancien trait ou style inconnu : aucun motif', () => {
  [undefined, {}, { dash: 'solid' }, { dash: 'zigzag' }, null].forEach((s) => expect(dashPattern(s)).toBeNull());
  expect(LINE_STYLES.map((s) => s.id).every(isLineStyle)).toBe(true);
  expect(isLineStyle('zigzag')).toBe(false);
});

test('le motif reste lisible de la plus fine à la plus grosse épaisseur', () => {
  [1, 2.5, 4, 12, 30].forEach((thickness) => {
    ['dashed', 'dotted'].forEach((dash) => {
      const [on, off] = dashPattern({ dash, thickness });
      expect(off).toBeGreaterThan(lineWidthOf({ dash, thickness })); // le vide dépasse les bouts ronds
      expect(on).toBeGreaterThan(0);
    });
  });
});

test('pointillés visibles à la pointe la plus fine ; les autres styles gardent leur largeur', () => {
  expect(lineWidthOf({ dash: 'dotted', thickness: 1 })).toBe(3.2);
  expect(lineWidthOf({ dash: 'dashed', thickness: 1 })).toBe(1);
  expect(lineWidthOf({ thickness: 12 })).toBe(12);
  expect(lineWidthOf({})).toBe(2);
});

test('la gomme garde le style sur les morceaux', () => {
  const parts = eraseStrokes([line], [{ x: 100, y: 0 }], 12);
  expect(parts).toHaveLength(2);
  expect(parts.every((p) => p.dash === 'dashed')).toBe(true);
});

test('le rendu image applique les tirets, et seulement à ces traits', () => {
  const ctx = Object.fromEntries(
    ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'stroke', 'setLineDash'].map((k) => [k, jest.fn()])
  );
  drawStroke(ctx, { ...line, dash: undefined });
  expect(ctx.setLineDash).not.toHaveBeenCalled();
  drawStroke(ctx, line);
  expect(ctx.setLineDash).toHaveBeenCalledWith(dashPattern(line));
});

test('couverture : modèle, couleur libre, valeur inconnue', () => {
  expect(coverColor('cover-emerald')).toBe('#1E9470');
  expect(coverColor('#12AB34')).toBe('#12AB34');
  [undefined, '', 'cover-inconnu', '#12', 'red', 'url(x)'].forEach((v) => expect(coverColor(v)).toBe('#3E6CC9'));
});
