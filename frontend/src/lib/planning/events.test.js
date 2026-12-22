import { addDays, eventError, fromISODate, layoutDay, loadEvents, occursOn, saveEvents, toISODate, weekDays, weekStart } from './events';
import { nativeSchedule, nextReminder, notificationId, reminderText } from './reminders';

const ev = (over = {}) => ({ id: 'a', title: 'Maths', kind: 'cours', date: '2026-12-21', start: '08:00', end: '10:00', weekly: false, place: '', reminder: 10, ...over });
const local = (iso, h = 0, m = 0) => {
  const d = fromISODate(iso);
  d.setHours(h, m, 0, 0);
  return d;
};
beforeEach(() => localStorage.clear());

test('la semaine commence le lundi, dimanche compris, et passe les mois', () => {
  expect(toISODate(weekStart(local('2026-12-27')))).toBe('2026-12-21');
  expect(toISODate(weekStart(local('2026-12-21', 23, 59)))).toBe('2026-12-21');
  expect(toISODate(weekStart(local('2027-01-01')))).toBe('2026-12-28');
  expect(toISODate(addDays(local('2026-02-28'), 1))).toBe('2026-03-01');
});

test('formulaire : titre, date et heures vérifiés', () => {
  expect(eventError(ev())).toBeNull();
  expect(eventError(ev({ title: '  ' }))).toMatch('titre');
  expect(eventError(ev({ date: '2026-02-30' }))).toMatch('date');
  expect(eventError(ev({ start: '' }))).toMatch('heures');
  expect(eventError(ev({ end: '08:00' }))).toMatch('après');
  expect(eventError(ev({ end: '07:00' }))).toMatch('après');
});

test('hebdomadaire : même jour, à partir de sa date seulement', () => {
  const w = ev({ weekly: true });
  expect(occursOn(w, '2026-12-28')).toBe(true);
  expect(occursOn(w, '2027-03-29')).toBe(true); // après le changement d'heure
  expect(occursOn(w, '2026-12-14')).toBe(false);
  expect(occursOn(w, '2026-12-29')).toBe(false);
  expect(occursOn(ev(), '2026-12-28')).toBe(false);
  expect(weekDays([w], local('2026-12-28'))[0].events).toHaveLength(1);
});

test('chevauchements côte à côte, groupes indépendants', () => {
  const out = layoutDay([
    ev({ id: '1', start: '08:00', end: '10:00' }),
    ev({ id: '2', start: '09:00', end: '11:00' }),
    ev({ id: '3', start: '10:00', end: '11:00' }),
    ev({ id: '4', start: '14:00', end: '15:00' }),
  ]);
  expect(out.map((e) => [e.id, e.col, e.cols])).toEqual([['1', 0, 2], ['2', 1, 2], ['3', 0, 2], ['4', 0, 1]]);
});

test('enregistrement : les entrées abîmées sont écartées', () => {
  expect(saveEvents([ev(), { id: 'x' }, null, ev({ id: 'b', kind: 'inconnu', reminder: 7 })])).toBe(true);
  expect(loadEvents().map((e) => [e.id, e.kind, e.reminder])).toEqual([['a', 'cours', 10], ['b', 'cours', null]]);
  localStorage.setItem('senote-planning', '{cassé');
  expect(loadEvents()).toEqual([]);
});

test('rappel : avant le cours, jamais dans le passé', () => {
  const now = local('2026-12-21', 7, 0);
  expect(nextReminder(ev(), now)).toEqual(local('2026-12-21', 7, 50));
  expect(nextReminder(ev(), local('2026-12-21', 7, 50))).toBeNull();
  expect(nextReminder(ev({ reminder: null }), now)).toBeNull();
  expect(nextReminder(ev({ weekly: true }), local('2026-12-21', 9, 0))).toEqual(local('2026-12-28', 7, 50));
  expect(nextReminder(ev({ weekly: true }), local('2027-06-01'))).toEqual(local('2027-06-07', 7, 50));
  expect(nextReminder(ev({ weekly: true, date: '2027-02-01' }), now)).toEqual(local('2027-02-01', 7, 50));
});

test('rappel à la veille et rappel qui passe minuit', () => {
  const now = local('2026-12-01');
  expect(nextReminder(ev({ reminder: 1440 }), now)).toEqual(local('2026-12-20', 8, 0));
  expect(nextReminder(ev({ start: '00:05', end: '01:00' }), now)).toEqual(local('2026-12-20', 23, 55));
  expect(reminderText(ev({ reminder: 1440, place: 'B12' })).body).toBe('Commence demain à 08:00 · B12');
});

test('Android : répétition hebdomadaire proche, échéance unique sinon', () => {
  const now = local('2026-12-21', 6, 0);
  const [soon, later, once] = nativeSchedule(
    [ev({ id: 'w', weekly: true }), ev({ id: 'f', weekly: true, date: '2027-02-01' }), ev({ id: 'o' }), ev({ id: 'none', reminder: null }), ev({ id: 'past', date: '2026-01-05' })],
    now
  );
  expect(soon.schedule.on).toEqual({ weekday: 2, hour: 7, minute: 50 }); // lundi
  expect(later.schedule.at).toEqual(local('2027-02-01', 7, 50));
  expect(once.schedule.at).toEqual(local('2026-12-21', 7, 50));
  expect(notificationId('w')).toBe(soon.id);
  expect(Number.isInteger(notificationId('ev-'.repeat(50)))).toBe(true);
});
