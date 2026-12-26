import { LIVE_MS, clearLive, liveAt, liveStroke, liveStrokeEnd, liveText, receiveLive, setLiveSender, settleLive } from './live';

let sent;
beforeEach(() => {
  jest.useFakeTimers();
  clearLive();
  sent = [];
  setLiveSender((page, msg) => void sent.push(msg));
});
afterEach(() => {
  liveStrokeEnd(null);
  jest.runOnlyPendingTimers();
  setLiveSender(null);
});

test('le trait part pendant l’écriture, par morceaux, puis entier à la levée', () => {
  const stroke = { id: 's1', color: '#000', points: [{ x: 1, y: 1 }] };
  liveStroke('p', stroke);
  stroke.points.push({ x: 2, y: 2 }, { x: 3, y: 3 });
  liveStroke('p', stroke);
  liveStroke('p', stroke);
  expect(sent).toHaveLength(1);
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent[1]).toMatchObject({ s: 's1', from: 1, done: false });
  expect(sent[1].points).toHaveLength(2);
  liveStrokeEnd(stroke);
  expect(sent[2]).toMatchObject({ from: 0, done: true });
  expect(sent[2].points).toHaveLength(3);
});

test('forme redressée : tout repart ; trait abandonné : annulé', () => {
  const stroke = { id: 's2', points: [{ x: 1, y: 1 }, { x: 2, y: 3 }] };
  liveStroke('p', stroke);
  stroke.points = [{ x: 0, y: 0 }, { x: 9, y: 9 }];
  liveStroke('p', stroke);
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent[1]).toMatchObject({ from: 0 });
  liveStrokeEnd(null);
  expect(sent[2]).toMatchObject({ s: 's2', cancel: true });
});

test('reçu : se forme point par point, disparaît quand le vrai trait arrive, et ne revient plus', () => {
  const part = (from, points, more) => receiveLive({ p: 'p', s: 'r', from, points, meta: { color: 'red' }, ...more });
  part(0, [{ x: 1 }]);
  part(1, [{ x: 2 }]);
  expect(liveAt('p').strokes[0].points).toHaveLength(2);
  part(5, [{ x: 6 }]); // trou : ignoré
  expect(liveAt('p').strokes[0].points).toHaveLength(2);
  settleLive('r');
  part(0, [{ x: 1 }], { done: true });
  expect(liveAt('p').strokes).toHaveLength(0);
});

test('texte : la dernière frappe part toujours ; un aperçu oublié s’efface seul', () => {
  liveText('p', { id: 't', text: 'b' });
  liveText('p', { id: 't', text: 'bo' });
  liveText('p', { id: 't', text: 'bon' });
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent.map((m) => m.box.text)).toEqual(['b', 'bon']);
  receiveLive({ p: 'p', box: { id: 't', text: 'bon' } });
  expect(liveAt('p').texts).toHaveLength(1);
  jest.advanceTimersByTime(2000);
  expect(liveAt('p').texts).toHaveLength(0);
});
