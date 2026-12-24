import { syncReminders } from './notifications';

const mockPlugin = {
  // Comme le vrai greffon Capacitor : répond à « then » sans jamais aboutir.
  then: () => {},
  checkPermissions: jest.fn(),
  getPending: jest.fn(),
  cancel: jest.fn(),
  schedule: jest.fn(),
};
jest.mock('@capacitor/local-notifications', () => ({ LocalNotifications: mockPlugin }));
jest.mock('../platform', () => ({ isNativeApp: () => true }));

const tomorrow = () => {
  const d = new Date(Date.now() + 2 * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const event = () => ({ id: 'a', title: 'Maths', date: tomorrow(), start: '08:00', end: '09:00', weekly: false, reminder: 10 });

beforeEach(() => {
  jest.clearAllMocks();
  mockPlugin.checkPermissions.mockResolvedValue({ display: 'granted' });
  mockPlugin.getPending.mockResolvedValue({ notifications: [{ id: 5, extra: { senote: 'planning' } }, { id: 9 }] });
});

test('remplace seulement les rappels de l’emploi du temps', async () => {
  await syncReminders([event()]);
  expect(mockPlugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 5 }] });
  expect(mockPlugin.schedule.mock.calls[0][0].notifications).toHaveLength(1);
});

test('permission refusée : rien n’est planifié ; liste vide : tout est annulé', async () => {
  mockPlugin.checkPermissions.mockResolvedValue({ display: 'denied' });
  await syncReminders([event()]);
  expect(mockPlugin.schedule).not.toHaveBeenCalled();
  await syncReminders([]);
  expect(mockPlugin.cancel).toHaveBeenCalledTimes(2);
});

test('une panne du greffon ne casse pas les synchronisations suivantes', async () => {
  mockPlugin.getPending.mockRejectedValueOnce(new Error('boum'));
  await syncReminders([event()]);
  await syncReminders([event()]);
  expect(mockPlugin.schedule).toHaveBeenCalledTimes(1);
});
