import { reminderItems } from './serverReminders';
import { missedReminders } from './missed';

jest.mock('../friends/api', () => ({}));

const event = (more = {}) => ({ id: 'a', title: 'Maths', date: '2026-12-28', start: '10:00', end: '11:00', weekly: false, place: 'S2', reminder: 10, ...more });

test('le serveur reçoit le prochain début, même quand « avant » est déjà passé', () => {
  const [item] = reminderItems([event()], new Date(2026, 11, 28, 9, 55), 'Africa/Dakar');
  expect(item).toMatchObject({ id: 'a', clock: '10:00', lead: 10, tz: 'Africa/Dakar' });
  expect(new Date(item.start)).toEqual(new Date(2026, 11, 28, 10, 0));
  expect(reminderItems([event({ reminder: null }), event({ date: '2026-12-01' })], new Date(2026, 11, 28, 9, 0))).toEqual([]);
  const [weekly] = reminderItems([event({ weekly: true })], new Date(2026, 11, 28, 10, 1));
  expect(new Date(weekly.start)).toEqual(new Date(2027, 0, 4, 10, 0));
});

test('rappel manqué : avant ou à l’heure, depuis la dernière visite seulement', () => {
  const at = (h, m) => new Date(2026, 11, 28, h, m);
  expect(missedReminders([event()], at(9, 0), at(9, 49))).toHaveLength(0);
  expect(missedReminders([event()], at(9, 0), at(9, 51))).toHaveLength(1);
  expect(missedReminders([event()], at(9, 55), at(10, 1))).toHaveLength(1);
  expect(missedReminders([event()], at(10, 1), at(12, 0))).toHaveLength(0);
});
