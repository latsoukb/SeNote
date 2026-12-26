import { LIVE_MS, SPREAD_MS, clearLive, gapFor, liveStroke, liveStrokeEnd, liveStrokesAt, liveText, liveTextsAt, onLivePaint, receiveLive, setLiveSender, settleLive, shownStroke } from './live';

let sent;
let viewers;
beforeEach(() => {
  jest.useFakeTimers();
  clearLive();
  sent = [];
  viewers = 1;
  setLiveSender({ viewers: () => viewers, send: (page, msg) => void sent.push({ ...msg, at: Date.now() }) });
});
afterEach(() => {
  liveStrokeEnd(null);
  jest.runOnlyPendingTimers();
  setLiveSender(null);
});

const pts = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ x: from + i, y: 1 }));

test('le trait part pendant l’écriture, un lot toutes les 40 ms, la fin sans tout renvoyer', () => {
  const stroke = { id: 's1', color: '#000', points: pts(1) };
  liveStroke('p', stroke);
  expect(sent).toHaveLength(1);
  stroke.points.push(...pts(2, 1));
  liveStroke('p', stroke);
  expect(sent).toHaveLength(1);
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent[1].g[0]).toMatchObject({ s: 's1', f: 1, n: 3 });
  expect(sent[1].g[0].m).toBeUndefined();
  stroke.points.push(...pts(1, 3));
  liveStroke('p', stroke);
  liveStrokeEnd(stroke);
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent[2].g[0]).toMatchObject({ f: 3, n: 4, d: 1 });
});

test('jamais plus d’un message par intervalle, même avec des traits courts en rafale', () => {
  for (let i = 0; i < 100; i += 1) {
    const stroke = { id: `r${i}`, points: pts(2) };
    liveStroke('p', stroke);
    liveStrokeEnd(stroke);
    jest.advanceTimersByTime(10);
  }
  jest.advanceTimersByTime(LIVE_MS);
  sent.slice(1).forEach((m, i) => expect(m.at - sent[i].at).toBeGreaterThanOrEqual(LIVE_MS));
  expect(new Set(sent.flatMap((m) => m.g.map((g) => g.s))).size).toBe(100);
});

test('rythme : 30 à 50 ms à deux, plus lent quand beaucoup de monde', () => {
  expect(gapFor(1, 1)).toBe(40);
  expect(gapFor(1, 2)).toBeLessThanOrEqual(50);
  // Deux qui écrivent l'un devant l'autre : sous les 100 messages par seconde, réceptions comprises.
  expect((2 * 2 * 1000) / gapFor(1, 2)).toBeLessThanOrEqual(85);
  expect(gapFor(5, 1)).toBeGreaterThan(50);
});

test('personne ne regarde : rien ; quelqu’un arrive : le trait repart entier', () => {
  viewers = 0;
  const stroke = { id: 's3', color: 'red', points: pts(3) };
  liveStroke('p', stroke);
  expect(sent).toHaveLength(0);
  viewers = 1;
  stroke.points.push(...pts(1, 3));
  liveStroke('p', stroke);
  expect(sent[0].g[0]).toMatchObject({ f: 0, n: 4, m: { color: 'red' } });
});

test('forme redressée : tout repart ; trait abandonné : annulé', () => {
  const stroke = { id: 's2', points: pts(2) };
  liveStroke('p', stroke);
  stroke.points = [{ x: 0, y: 0 }, { x: 9, y: 9 }, { x: 10, y: 9 }];
  liveStroke('p', stroke);
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent[1].g[0]).toMatchObject({ f: 0 });
  liveStrokeEnd(null);
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent[2].g[0]).toEqual({ s: 's2', c: 1 });
});

test('reçu : se forme point par point, disparaît quand le vrai trait arrive, et ne revient plus', () => {
  let shown = [];
  const off = onLivePaint(() => liveStrokesAt('p').forEach((e) => shown.push(shownStroke(e).points.length)));
  const part = (f, q, more) => receiveLive({ p: 'p', t: Date.now(), g: [{ s: 'r', f, n: f + q.length, q, w: [Date.now(), Date.now()], ...more }] });
  part(0, [[1, 1], [2, 1], [3, 1], [4, 1]], { m: { color: 'red' } });
  jest.advanceTimersByTime(SPREAD_MS * 3);
  expect(shown[0]).toBeLessThan(4);
  expect(shown[shown.length - 1]).toBe(4);
  part(4, [[5, 1]]);
  part(9, [[9, 1]]); // trou : ignoré
  expect(liveStrokesAt('p')[0].points).toHaveLength(5);
  expect(liveStrokesAt('p')[0].meta).toEqual({ color: 'red' });
  settleLive('r');
  part(0, [[1, 1]], { d: 1 });
  expect(liveStrokesAt('p')).toHaveLength(0);
  off();
});

test('texte : la dernière frappe part toujours ; un aperçu oublié s’efface seul', () => {
  liveText('p', { id: 't', text: 'b' });
  liveText('p', { id: 't', text: 'bo' });
  liveText('p', { id: 't', text: 'bon' });
  jest.advanceTimersByTime(LIVE_MS);
  expect(sent.map((m) => m.x[0].text)).toEqual(['b', 'bon']);
  receiveLive({ p: 'p', x: [{ id: 't', text: 'bon' }] });
  expect(liveTextsAt('p')).toHaveLength(1);
  jest.advanceTimersByTime(2000);
  expect(liveTextsAt('p')).toHaveLength(0);
});
