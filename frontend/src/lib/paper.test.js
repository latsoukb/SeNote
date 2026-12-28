import { PAPER_COLORS, PAPER_TYPES, inkOn, isDarkPaper, paperId, paperName, paperUrl, parsePaper, vectorPaper } from './paper';
import { getPageBackground, normalizeTemplateId } from './pageTemplates';
import { PAGE_H, PAGE_W } from './pageDimensions';

test('identifiants : le blanc garde le nom d’avant, la couleur s’ajoute seulement quand elle existe', () => {
  expect(paperId('grid')).toBe('grid');
  expect(paperId('grid', 'black')).toBe('grid-black');
  expect(paperId('seyes', 'black')).toBe('seyes');
  PAPER_TYPES.forEach((t) =>
    PAPER_COLORS.forEach((c) => {
      const got = parsePaper(paperId(t.id, c.id));
      expect(got).toEqual({ type: t.id, color: t.colors ? c.id : 'white' });
    })
  );
  expect(parsePaper('grid-margin-yellow')).toEqual({ type: 'grid-margin', color: 'yellow' });
  expect(parsePaper('inconnu-black')).toEqual({ type: 'inconnu-black', color: 'white' });
});

test('le quadrillé garde ses carreaux de 5 mm aux mêmes places que l’ancien, dans les trois couleurs', () => {
  const [white, yellow, black] = ['grid', 'grid-yellow', 'grid-black'].map(vectorPaper);
  expect(white.xs[1]).toBeCloseTo(21.43, 1);
  expect(white.ys[1]).toBeCloseTo(30.07, 1);
  expect(white.xs).toHaveLength(42 + (white.xs[42] !== undefined ? 1 : 0));
  expect(yellow.xs).toEqual(white.xs);
  expect(black.ys).toEqual(white.ys);
  expect(vectorPaper('grid-margin').marginX).toBeCloseTo(145.78, 1);
});

test('interligne large plus espacé que l’étroit, lignes dans la page', () => {
  const gap = (id) => vectorPaper(id).ys[1] - vectorPaper(id).ys[0];
  expect(gap('lined-wide')).toBeGreaterThan(gap('lined-narrow'));
  ['lined-wide', 'lined-narrow'].forEach((id) => expect(Math.max(...vectorPaper(id).ys)).toBeLessThan(PAGE_H));
});

test('anciens modèles toujours reconnus', () => {
  ['seyes', 'millimeter', 'music'].forEach((id) => expect(getPageBackground({ template: id }).src).toMatch(/\/templates\/.+\.png$/));
  expect(normalizeTemplateId('grid-css')).toBe('grid');
  expect(getPageBackground({ template: 'lined' }).className).toBe('paper-lined');
  expect(getPageBackground({ template: 'grid' }).src).toMatch(/^data:image\/svg/);
  expect(getPageBackground({ template: 'grid', pdfBackground: 'x' }).src).toBe('x');
  expect(decodeURIComponent(paperUrl('blank-black'))).toContain(`viewBox="0 0 ${PAGE_W} ${PAGE_H}"`);
  expect(paperName('grid-black')).toBe('Quadrillé, noir');
});

test('encre sur papier noir : lisible à l’écran, couleur enregistrée intacte', () => {
  expect(isDarkPaper({ template: 'grid-black' })).toBe(true);
  expect(isDarkPaper({ template: 'grid-black', pdfBackground: 'x' })).toBe(false);
  expect(inkOn('#0F172A', false)).toBe('#0F172A');
  expect(inkOn('#0F172A', true)).toMatch(/^#[E-F]/);
  expect(inkOn('#FFFFFF', true)).toBe('#FFFFFF');
  expect(inkOn('#2563EB', true)).not.toBe('#2563EB');
  expect(inkOn('rgb(1,2,3)', true)).toBe('rgb(1,2,3)');
});
