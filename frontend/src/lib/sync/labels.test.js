import { relativeTime, syncLabel } from './labels';

test('états de synchronisation lisibles', () => {
  const now = 1_000_000;
  expect(syncLabel({ status: 'syncing', pending: 2, lastSyncAt: 0 }, now).tone).toBe('busy');
  expect(syncLabel({ status: 'idle', pending: 0, lastSyncAt: now - 120_000 }, now)).toMatchObject({ title: 'À jour', detail: 'il y a 2 min', tone: 'ok' });
  expect(syncLabel({ status: 'idle', pending: 3, lastSyncAt: now }, now).title).toBe('3 modifications à envoyer');
  expect(syncLabel({ status: 'offline', pending: 1, lastSyncAt: now }, now).detail).toMatch(/1 modification sera envoyée/);
  expect(syncLabel({ status: 'error', pending: 0, lastSyncAt: 0 }, now).tone).toBe('error');
  expect(relativeTime(now - 10_000, now)).toBe('à l’instant');
  expect(syncLabel({ status: 'disconnected', pending: 4 }, now).title).toBe('Drive non connecté');
  expect(syncLabel({ status: 'error', error: 'quota', pending: 1 }, now).title).toBe('Drive plein');
  expect(syncLabel({ status: 'error', error: 'auth', pending: 1 }, now).title).toBe('Reconnecte Google Drive');
});
