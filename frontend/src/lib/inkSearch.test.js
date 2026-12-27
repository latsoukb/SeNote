import { inkSignature, notebooksWithText, pagesToRead, searchPages, splitPages } from './inkSearch';

const line = (y, n) => Array.from({ length: 4 }, (_, i) => ({ id: `s${n}${i}`, points: [{ x: 50 + i * 40, y }, { x: 70 + i * 40, y: y + 24 }] }));
const page = { id: 'p1', strokes: [...line(100, 'a'), ...line(200, 'b')], textBoxes: [{ x: 5, y: 6, width: 90, text: 'Théorème de Thalès' }] };

test('réponse découpée par page ; page manquante ou illisible', () => {
  expect(splitPages('=== 1 ===\nBonjour\n\nle monde\n=== 2 ===\n[illisible]', 3)).toEqual([['Bonjour', 'le monde'], [], null]);
  expect(splitPages('Une seule page', 1)).toEqual([['Une seule page']]);
  expect(splitPages('=== 9 ===\nhors', 1)).toEqual([null]);
});

test('écriture et texte tapé, sans accents ni majuscules, avec la ligne trouvée', () => {
  const index = new Map([['p1', { pageId: 'p1', sig: inkSignature(page), lines: ['La Révolution française', 'commence en 1789'] }]]);
  const [hit] = searchPages([{ id: 'p0' }, page], index, 'revolution');
  expect(hit).toMatchObject({ pageIndex: 1, ink: true, excerpt: 'La Révolution française' });
  expect(hit.box.y).toBeLessThan(130);
  expect(searchPages([page], index, '1789')[0].box.y).toBeGreaterThan(150);
  expect(searchPages([page], new Map(), 'THALES')[0]).toMatchObject({ ink: false });
  expect(searchPages([page], index, 'x')).toEqual([]);
});

test('page modifiée après lecture : à relire, trouvée sans zone', () => {
  const index = new Map([['p1', { pageId: 'p1', sig: 'avant', lines: ['mitose', 'x'] }]]);
  expect(pagesToRead([page, { id: 'vide', strokes: [] }], index)).toEqual([page]);
  expect(searchPages([page], index, 'mitose')[0].box).toBe(null);
  const fresh = new Map([['p1', { sig: inkSignature(page), lines: [] }]]);
  expect(pagesToRead([page], fresh)).toEqual([]);
});

test('cahiers contenant le mot', () => {
  const nbs = [{ id: 'n1', sections: [{ pages: [page] }] }, { id: 'n2', sections: [] }];
  expect([...notebooksWithText(nbs, new Map(), 'thales')]).toEqual(['n1']);
});
