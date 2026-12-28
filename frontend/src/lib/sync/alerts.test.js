import { LATE_MS, syncAlert, waitingSince } from './alerts';

const DAY = 86_400_000;
const now = 1_800_000_000_000;
const base = { status: 'idle', error: null, pending: 0, connected: true, quotaLevel: 'ok' };

test('Drive plein : dit tout de suite, puis une fois par jour', () => {
  const full = { ...base, status: 'error', error: 'quota', pending: 2 };
  expect(syncAlert(full, {}, now).id).toBe('full');
  expect(syncAlert(full, { told: { full: now - DAY + 1 } }, now)).toBeNull();
  expect(syncAlert(full, { told: { full: now - DAY } }, now).id).toBe('full');
});

test('envoi en retard : après trois jours seulement, avec le nombre', () => {
  const late = { ...base, status: 'offline', pending: 1 };
  expect(syncAlert(late, { since: now - LATE_MS + 1 }, now)).toBeNull();
  expect(syncAlert(late, { since: now - 5 * DAY }, now)).toMatchObject({ id: 'late', title: 'Rien n’est sauvegardé depuis 5 jours' });
  expect(syncAlert({ ...late, pending: 3 }, { since: now - 5 * DAY }, now).description).toMatch(/^3 modifications attendent/);
});

test('presque plein : prévenu avant l’arrêt ; à jour ou sans Drive : silence', () => {
  expect(syncAlert({ ...base, quotaLevel: 'high' }, {}, now).id).toBe('high');
  expect(syncAlert(base, {}, now)).toBeNull();
  expect(syncAlert({ ...base, connected: false, pending: 9, quotaLevel: 'full' }, { since: 1 }, now)).toBeNull();
});

test('le retard survit aux relances de l’application, et s’arrête à la première sauvegarde réussie', () => {
  const start = { status: 'idle', pending: 0, lastSyncAt: 0 };
  expect(waitingSince({ ...start, pending: 2 }, 0, now)).toBe(now);
  expect(waitingSince(start, now - 2 * DAY, now)).toBe(now - 2 * DAY);
  expect(waitingSince({ ...start, status: 'syncing' }, now - 2 * DAY, now)).toBe(now - 2 * DAY);
  expect(waitingSince({ status: 'offline', pending: 1, lastSyncAt: 5 }, now - 2 * DAY, now)).toBe(now - 2 * DAY);
  expect(waitingSince({ status: 'idle', pending: 0, lastSyncAt: 5 }, now - 2 * DAY, now)).toBe(0);
});
