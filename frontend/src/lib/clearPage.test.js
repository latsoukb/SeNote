import { clearablePart, withPart, withoutPart } from './clearPage';

const page = {
  id: 'p1',
  template: 'grid-black',
  margin: 'left',
  pdfBackground: 'ref',
  strokes: [{ id: 'a' }, { id: 'b' }],
  textBoxes: [{ id: 't' }],
  images: [{ id: 'i' }],
  masks: [{ id: 'm' }],
  instruments: [{ id: 'r' }],
};

test('efface tout le contenu, garde la page, le papier, le document et la marge', () => {
  const after = { ...page, ...withoutPart(page, clearablePart(page)) };
  expect(after).toEqual({ id: 'p1', template: 'grid-black', margin: 'left', pdfBackground: 'ref', strokes: [], textBoxes: [], images: [], masks: [], instruments: [] });
});

test('annuler remet tout, sans perdre ce qui a été écrit depuis', () => {
  const removed = clearablePart(page);
  const later = { ...page, ...withoutPart(page, removed), strokes: [{ id: 'neuf' }] };
  const back = { ...later, ...withPart(later, removed) };
  expect(back.strokes.map((s) => s.id)).toEqual(['a', 'b', 'neuf']);
  expect(back.textBoxes).toEqual(page.textBoxes);
  // Annuler deux fois ne crée pas de doublon.
  expect({ ...back, ...withPart(back, removed) }).toEqual(back);
});

test('invité d’un cahier partagé : seulement ses éléments', () => {
  const removed = clearablePart(page, (kind, id) => kind === 'stroke' && id === 'a');
  expect(removed).toEqual({ strokes: [{ id: 'a' }] });
  expect(withoutPart(page, removed).strokes).toEqual([{ id: 'b' }]);
});

test('rien à effacer', () => {
  expect(clearablePart({ id: 'p', strokes: [], textBoxes: [] })).toBeNull();
  expect(clearablePart(page, () => false)).toBeNull();
});
