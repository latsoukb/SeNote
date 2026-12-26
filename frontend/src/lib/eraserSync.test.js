import { eraseStrokes, repairStrokeIds } from './eraser';
import { planPush, seenAfter } from './collab/model';

const line = (id, y) => ({ id, type: 'pen', points: Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y })) });

test('gomme : un trait pas touché reste le même, et les identifiants restent courts après cent passages', () => {
  const far = line('loin', 500);
  let strokes = [far, line('pres', 0)];
  for (let i = 0; i < 100; i += 1) strokes = eraseStrokes(strokes, [{ x: (i % 19) * 10, y: 0 }], 4);
  expect(strokes[0]).toBe(far);
  strokes.forEach((s) => expect(s.id.length).toBeLessThanOrEqual(80));
  expect(new Set(strokes.map((s) => s.id)).size).toBe(strokes.length);
});

test('identifiants trop longs déjà enregistrés : remplacés au chargement', () => {
  const nb = { sections: [{ pages: [{ strokes: [line(`s${'-f0'.repeat(50)}`, 0), line('ok', 1)] }] }] };
  const [a, b] = repairStrokeIds(nb).sections[0].pages[0].strokes;
  expect(a.id.length).toBeLessThanOrEqual(80);
  expect(b.id).toBe('ok');
});

test('effacement dont l’envoi échoue : renvoyé comme effacement, jamais pris pour une perte', () => {
  const nb = (strokes, els) => ({ id: 'n', sections: [{ id: 's', pages: [{ id: 'p', strokes }] }], collab: { els } });
  const els = { 'stroke:a': [1, 'x', 'p', 1] };
  const before = new Set(['stroke:a']);
  const first = planPush(nb([], els), 1, before);
  const second = planPush(nb([], els), 2, seenAfter(first.keys, before, els));
  expect(second.lost).toEqual([]);
  expect(second.items.filter((i) => i.deleted).map((i) => i.id)).toContain('a');
});
