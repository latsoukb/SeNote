import { alertId, channelFor, plannedAlerts, ring, syncAlerts, askPermissionOnce, NATIVE_DELAY_MS } from './alerts';
import { emptyState, pause, setSetting, start, stop } from './engine';
import { isNativeApp } from '../platform';
import { notificationPermission } from '../planning/notifications';

jest.mock('../platform', () => ({ isNativeApp: jest.fn(() => true) }));
jest.mock('../planning/notifications', () => ({ notificationPermission: jest.fn() }));

let mockPending = [];
const mockPlugin = {
  // Comme le vrai greffon Capacitor : répond à « then » sans jamais aboutir.
  then: () => {},
  getPending: jest.fn(async () => ({ notifications: mockPending })),
  cancel: jest.fn(async ({ notifications }) => {
    mockPending = mockPending.filter((p) => !notifications.some((n) => n.id === p.id));
  }),
  schedule: jest.fn(async ({ notifications }) => {
    mockPending = [...mockPending.filter((p) => !notifications.some((n) => n.id === p.id)), ...notifications];
  }),
  createChannel: jest.fn(async () => {}),
};
jest.mock('@capacitor/local-notifications', () => ({ LocalNotifications: mockPlugin }));

const P = { focus: 25, short: 5, long: 15 };
let visibility = 'visible';
Object.defineProperty(document, 'visibilityState', { get: () => visibility, configurable: true });
const play = jest.fn(() => Promise.resolve());
window.Audio = jest.fn(() => ({ play, pause: jest.fn() }));
navigator.vibrate = jest.fn();

beforeEach(() => {
  mockPending = [];
  visibility = 'visible';
  localStorage.clear();
  // react-scripts réinitialise les mocks avant chaque test : leurs réponses se redonnent ici.
  play.mockImplementation(() => Promise.resolve());
  window.Audio = jest.fn(() => ({ play, pause: jest.fn() }));
  navigator.vibrate = jest.fn();
  mockPlugin.getPending.mockImplementation(async () => ({ notifications: mockPending }));
  mockPlugin.cancel.mockImplementation(async ({ notifications }) => {
    mockPending = mockPending.filter((p) => !notifications.some((n) => n.id === p.id));
  });
  mockPlugin.schedule.mockImplementation(async ({ notifications }) => {
    mockPending = [...mockPending.filter((p) => !notifications.some((n) => n.id === p.id)), ...notifications];
  });
  mockPlugin.createChannel.mockImplementation(async () => {});
  isNativeApp.mockReturnValue(true);
  notificationPermission.mockResolvedValue('granted');
});

test('fins annoncées : la concentration et la pause qui suit', () => {
  const s = start(emptyState(), P, null, 1000);
  expect(plannedAlerts(s).map((a) => [a.phase, a.at])).toEqual([['focus', 1000 + 25 * 60000], ['short', 1000 + 30 * 60000]]);
  expect(plannedAlerts(setSetting(s, 'auto', false))).toHaveLength(1);
  expect(plannedAlerts(pause(s, 2000))).toEqual([]);
  expect(plannedAlerts(emptyState())).toEqual([]);
  expect(plannedAlerts({ ...s, session: { ...s.session, cycle: 3 } })[0].next).toBe('long');
});

test('programmation, puis annulation à la pause et à l’arrêt', async () => {
  const s = start(emptyState(), P, null, Date.now());
  await syncAlerts(s);
  expect(mockPending).toHaveLength(2);
  expect(mockPending[0].schedule.at.getTime()).toBe(s.session.endsAt + NATIVE_DELAY_MS);
  await syncAlerts(s);
  expect(mockPending).toHaveLength(2);
  await syncAlerts(pause(s, Date.now()));
  expect(mockPending).toEqual([]);
  await syncAlerts(s);
  visibility = 'hidden';
  await syncAlerts(stop(s, Date.now()));
  expect(mockPending).toEqual([]);
});

test('ne touche pas aux rappels de l’emploi du temps', async () => {
  mockPending = [{ id: 7, extra: { senote: 'planning' } }];
  await syncAlerts(stop(start(emptyState(), P, null, Date.now()), Date.now()));
  expect(mockPending).toHaveLength(1);
});

test.each([['hidden', 1], ['visible', 0]])('fin passée, app %s : %i alerte système gardée', async (state, left) => {
  visibility = state;
  const end = Date.now() - 100;
  mockPending = [{ id: alertId(end), extra: { senote: 'pomodoro', end } }];
  await syncAlerts(emptyState());
  expect(mockPending).toHaveLength(left);
});

test.each(['denied', 'prompt', 'unsupported'])('permission %s : rien n’est programmé, rien ne casse', async (p) => {
  notificationPermission.mockResolvedValue(p);
  await syncAlerts(start(emptyState(), P, null, Date.now()));
  expect(mockPlugin.schedule).not.toHaveBeenCalled();
});

test('greffon en échec : la synchro suivante repart', async () => {
  mockPlugin.getPending.mockRejectedValueOnce(new Error('x'));
  const s = start(emptyState(), P, null, Date.now());
  await syncAlerts(s);
  await syncAlerts(s);
  expect(mockPending).toHaveLength(2);
});

test('canaux Android selon son et vibration', () => {
  const all = [true, false].flatMap((sound) => [true, false].map((vibration) => channelFor({ sound, vibration })));
  expect(new Set(all.map((c) => c.id)).size).toBe(4);
  expect(channelFor({ sound: false, vibration: true })).toMatchObject({ sound: 'pomodoro_silence.wav', vibration: true, importance: 4 });
  expect(channelFor({ sound: false, vibration: false })).toMatchObject({ importance: 2, vibration: false });
});

test.each([
  [true, true, 1, 1],
  [false, true, 0, 1],
  [true, false, 1, 0],
  [false, false, 0, 0],
])('son %p, vibration %p', async (sound, vibration, plays, buzzes) => {
  await ring({ phase: 'focus', next: 'short', at: Date.now() }, { sound, vibration });
  expect(play).toHaveBeenCalledTimes(plays);
  expect(navigator.vibrate).toHaveBeenCalledTimes(buzzes);
});

test('Android : pas de double sonnerie quand la notification système s’en charge', async () => {
  visibility = 'hidden';
  await ring({ phase: 'focus', next: 'short', at: Date.now() }, { sound: true, vibration: true });
  visibility = 'visible';
  await ring({ phase: 'focus', next: 'short', at: Date.now() - 30000 }, { sound: true, vibration: true });
  expect(play).not.toHaveBeenCalled();
});

test('Android, permission refusée : l’app sonne elle-même', async () => {
  notificationPermission.mockResolvedValue('denied');
  visibility = 'hidden';
  await ring({ phase: 'focus', next: 'short', at: Date.now() }, { sound: true, vibration: true });
  expect(play).toHaveBeenCalled();
});

test('navigateur en arrière-plan : notification du navigateur, muette si le son est coupé', async () => {
  isNativeApp.mockReturnValue(false);
  visibility = 'hidden';
  window.Notification = jest.fn();
  await ring({ phase: 'short', next: 'focus', at: Date.now() }, { sound: false, vibration: false });
  expect(window.Notification).toHaveBeenCalledWith('Pause terminée', expect.objectContaining({ silent: true }));
});

test('la permission n’est demandée qu’une fois', async () => {
  notificationPermission.mockImplementation(async () => 'prompt');
  await askPermissionOnce();
  await askPermissionOnce();
  expect(notificationPermission.mock.calls.filter(([ask]) => ask)).toHaveLength(1);
});
