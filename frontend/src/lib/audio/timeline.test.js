import { formatSeconds, nearestStroke, secondsAt, strokeTime, timelineOf, writtenAt } from './timeline';

const T = 1798300000000;
const stroke = (ms, x = 0) => ({ id: `s-${T + ms}-ab`, points: [{ x, y: 10 }, { x: x + 20, y: 10 }] });

test('heure d’un trait lue dans son identifiant, morceaux de gomme compris', () => {
  expect(strokeTime({ id: `s-${T}-abc123` })).toBe(T);
  expect(strokeTime({ id: `s-${T}-abc123-g2` })).toBe(T);
  expect(strokeTime({ id: 'vieux' })).toBe(null);
  expect(strokeTime(null)).toBe(null);
});

test('pause : ce qui est écrit pendant n’a pas de son, la suite reste calée', () => {
  const rec = { startedAt: T, duration: 20, segments: [{ at: T, from: 0 }, { at: T + 60000, from: 10 }] };
  expect(secondsAt(rec, T + 5000)).toBe(5);
  expect(secondsAt(rec, T + 30000)).toBe(null);
  expect(secondsAt(rec, T + 65000)).toBe(15);
  expect(secondsAt(rec, T - 1)).toBe(null);
  expect(secondsAt(rec, T + 90000)).toBe(null);
});

test('traits écrits au moment écouté, sur la page du dernier', () => {
  const rec = { startedAt: T, duration: 60, segments: [{ at: T, from: 0 }] };
  const pages = [{ id: 'p1', strokes: [stroke(9000), stroke(1000)] }, { id: 'p2', strokes: [stroke(10000), { id: 'x', points: [] }] }];
  const line = timelineOf(rec, pages);
  expect(line.map((t) => t.second)).toEqual([1, 9, 10]);
  expect(writtenAt(line, 9.5).pageId).toBe('p1');
  expect(writtenAt(line, 10.5)).toEqual({ pageId: 'p2', ids: new Set([`s-${T + 10000}-ab`]) });
  expect(writtenAt(line, 40)).toBe(null);
});

test('trait le plus proche du doigt', () => {
  const near = stroke(0, 100);
  expect(nearestStroke([stroke(1, 0), near], { x: 118, y: 20 })).toBe(near);
  expect(nearestStroke([near], { x: 400, y: 400 })).toBe(null);
});

test('durées', () => {
  expect(formatSeconds(65)).toBe('1:05');
  expect(formatSeconds(3725)).toBe('1:02:05');
});
