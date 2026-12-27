import { announcements, duration, pending, planningEvents, schoolYear, schoolYearLabel, studentState } from './status';
import { eventError } from '../planning/events';

const NOW = Date.parse('2026-03-10T10:00:00Z');
const due = (hours) => new Date(NOW + hours * 3600_000).toISOString();

test('couleurs : blanc, jaune, rouge, vert, gris', () => {
  const tone = (h, copy = null) => studentState({ due_at: due(h), copy }, NOW).tone;
  expect([tone(100), tone(72), tone(25), tone(24), tone(1), tone(-1)]).toEqual(['white', 'yellow', 'yellow', 'red', 'red', 'grey']);
  expect(tone(-5, { late: false })).toBe('green');
  expect(studentState({ due_at: due(1), copy: { late: true } }, NOW).label).toBe('Remis en retard');
  expect(studentState({ due_at: due(-25), copy: null }, NOW).label).toBe('En retard de 1 j 1 h');
  expect(studentState({ due_at: due(1), copy: { returned_at: due(0) } }, NOW).id).toBe('returned');
});

test('durées', () => {
  expect([duration(1000), duration(3600_000), duration(3660_000), duration(48 * 3600_000)]).toEqual(['1 min', '1 h', '1 h 1 min', '2 j']);
});

test('agenda : seulement ce qui reste à rendre, événements valides même à minuit', () => {
  const learning = [
    { id: 'a', title: 'x'.repeat(200), due_at: new Date(2026, 2, 12, 0, 0).toISOString(), copy: null },
    { id: 'b', title: 'y', due_at: new Date(2026, 2, 12, 23, 59).toISOString(), copy: null },
    { id: 'c', title: 'z', due_at: due(5), copy: {} },
  ];
  const events = planningEvents(learning);
  expect(events.map((e) => [e.id, e.start, e.end])).toEqual([['devoir:a', '00:00', '00:30'], ['devoir:b', '23:29', '23:59']]);
  events.forEach((e) => expect(eventError(e)).toBeNull());
  expect(pending(learning, NOW).map((d) => d.id)).toEqual(['a', 'b']);
});

test('annonces : une seule fois chacune', () => {
  const data = { learning: [{ id: 'a', title: 'T', due_at: due(5), copy: null }] };
  const first = announcements(data, new Set());
  expect(first.fresh).toHaveLength(1);
  expect(announcements(data, new Set(first.keys)).fresh).toHaveLength(0);
});

test('classe archivée : plus rien à rendre ni à annoncer, la correction reste', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const d = { id: 'a', title: 'T', archived: true, due_at: '2026-12-02T12:00:00Z' };
  expect(studentState(d, now).label).toBe('Classe archivée');
  expect(pending([d], now)).toEqual([]);
  expect(planningEvents([d])).toEqual([]);
  expect(announcements({ learning: [d] }, new Set()).fresh).toEqual([]);
  expect(studentState({ ...d, copy: { returned_at: '2026-12-01T10:00:00Z' } }, now).label).toBe('Corrigé');
});

test('année scolaire : elle change au 1er septembre', () => {
  expect([schoolYear('2026-08-31T23:59:00Z'), schoolYear('2026-09-01T00:00:00Z'), schoolYear('2027-07-15T12:00:00Z')]).toEqual([2025, 2026, 2026]);
  expect(schoolYearLabel(2026)).toBe('2026-2027');
  const past = { id: 'vieux', title: 'T', due_at: '2026-06-10T10:00:00Z', copy: null };
  expect(pending([past], Date.parse('2026-10-01T10:00:00Z'))).toEqual([]);
});
