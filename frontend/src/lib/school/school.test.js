/** Horaire de l'école, Premium de la tablette et actions refusées pendant les cours. */
import { setActiveAccount } from '../accountScope';
import { weekDays, weekStart } from '../planning/events';

const mockRpc = jest.fn();
const mockKiosk = { setSchedule: jest.fn(), getStatus: jest.fn(), getTablet: jest.fn(), attestTablet: jest.fn(), signTablet: jest.fn(), setTablet: jest.fn() };
const mockInvoke = jest.fn();
const mockToast = jest.fn();
jest.mock('../supabase', () => ({ supabase: { rpc: (...a) => mockRpc(...a), functions: { invoke: (...a) => mockInvoke(...a) } } }));
jest.mock('../../plugins/kiosk', () => ({ Kiosk: { setSchedule: (a) => mockKiosk.setSchedule(a), getStatus: () => mockKiosk.getStatus(), getTablet: () => mockKiosk.getTablet(), attestTablet: (a) => mockKiosk.attestTablet(a), signTablet: (a) => mockKiosk.signTablet(a), setTablet: (a) => mockKiosk.setTablet(a) } }));
jest.mock('sonner', () => ({ toast: (...a) => mockToast(...a) }));
const { loadTimetable, refreshTimetable, schoolClosures, schoolEvents } = require('./timetable');
const { proveTablet, TABLET_PREMIUM } = require('./tablet');
const { refuseDuringSchool } = require('../kioskLock');

const group = {
  id: 'g1', name: '3e B', school: 'Lycée A', tz: 'Africa/Dakar',
  lessons: [{ day: 1, start: '08:00', end: '10:00', subject: 'Maths', room: 'B2' }, { day: 7, start: '09:00', end: '10:00', subject: 'Club', room: '' }],
  closures: [{ id: 'c1', from: '2027-01-11', to: '2027-01-12', label: 'Fête' }],
};
const answer = (account, groups = [group]) => ({ data: { account, now: 1798000000000, groups }, error: null });
const native = (on) => { window.Capacitor = on ? { isNativePlatform: () => true } : undefined; };

beforeEach(() => {
  localStorage.clear();
  [mockRpc, mockInvoke, mockToast, ...Object.values(mockKiosk)].forEach((m) => m.mockReset());
  mockKiosk.setSchedule.mockResolvedValue({});
  setActiveAccount('awa');
  native(true);
});
afterAll(() => native(false));

test('l’horaire reçu est gardé, confié à Android, et survit à une panne', async () => {
  mockRpc.mockResolvedValue(answer('awa'));
  await refreshTimetable('awa');
  expect(mockKiosk.setSchedule.mock.calls[0][0].schedule).toMatchObject({ account: 'awa', now: 1798000000000, groups: [group], age: expect.any(Number) });
  mockRpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
  await refreshTimetable('awa');
  expect(loadTimetable('awa').groups).toEqual([group]);
  expect(mockKiosk.setSchedule).toHaveBeenCalledTimes(1);
});

test('réponse d’un autre compte : jamais enregistrée ; chaque compte a son horaire', async () => {
  mockRpc.mockResolvedValue(answer('modou'));
  expect(await refreshTimetable('awa')).toBeNull();
  expect(mockKiosk.setSchedule).not.toHaveBeenCalled();
  mockRpc.mockResolvedValue(answer('awa'));
  await refreshTimetable('awa');
  setActiveAccount('modou');
  expect(loadTimetable('modou')).toBeNull();
});

test('classe quittée : l’horaire disparaît aussi de l’agenda', async () => {
  mockRpc.mockResolvedValue(answer('awa'));
  await refreshTimetable('awa');
  mockRpc.mockResolvedValue(answer('awa', []));
  await refreshTimetable('awa');
  expect(schoolEvents(loadTimetable('awa'), new Date(2027, 0, 4))).toEqual([]);
});

test('agenda : bons jours, rien les jours sans cours, jamais enregistré avec les cours de l’élève', () => {
  const t = { groups: [group] };
  const monday = weekStart(new Date(2027, 0, 6));
  const week = weekDays(schoolEvents(t, monday), monday);
  expect(week.map((d) => d.events.length)).toEqual([1, 0, 0, 0, 0, 0, 1]);
  expect(week[0].events[0]).toMatchObject({ title: 'Maths', start: '08:00', place: 'B2', school: true });
  const next = weekStart(new Date(2027, 0, 11));
  expect(schoolEvents(t, next).map((e) => e.title)).toEqual(['Club']);
  expect(schoolClosures(t, next).map((c) => c.label)).toEqual(['Fête']);
  expect(schoolClosures(t, monday)).toEqual([]);
  expect(schoolEvents(null, monday)).toEqual([]);
  expect(localStorage.getItem('senote-planning')).toBeNull();
});

const TOKEN = 'a'.repeat(64);
/** Le serveur : un défi, puis `answers` dans l'ordre. */
const server = (...answers) => mockInvoke.mockImplementation(async (name, { body }) => {
  expect(name).toBe('tablet');
  if (body.action === 'challenge') return { data: { nonce: 'n' }, error: null };
  const data = answers.shift();
  return data ? { data, error: null } : { data: null, error: new Error('réseau') };
});
const actions = () => mockInvoke.mock.calls.map(([, { body }]) => body.action);

test('libellé exact du Premium de tablette', () => expect(TABLET_PREMIUM).toBe('Premium à vie sur cette tablette SeNote seulement'));

test('tablette neuve : la puce s’enregistre avec le QR, puis prouve à chaque ouverture, sans jamais envoyer de compte', async () => {
  mockKiosk.getTablet.mockResolvedValue({ token: TOKEN, keyId: '' });
  mockKiosk.attestTablet.mockResolvedValue({ chain: ['c'], idChain: null });
  mockKiosk.setTablet.mockResolvedValue({ deviceOwner: true, premium: true, premiumUntil: 9 });
  server({ state: 'active', now: 1, until: 2, freeUntil: 0, rescue: [] }, { state: 'active', now: 3, until: 4 });
  expect(await proveTablet()).toBe('active');
  expect(mockKiosk.setTablet.mock.calls[0][0].answer).toMatchObject({ state: 'active', until: 2 });
  mockKiosk.getTablet.mockResolvedValue({ token: TOKEN, keyId: 'k' });
  mockKiosk.signTablet.mockResolvedValue({ signature: 's' });
  expect(await proveTablet()).toBeNull(); // rien à redire
  expect(actions()).toEqual(['challenge', 'register', 'challenge', 'prove']);
  expect(JSON.stringify(mockInvoke.mock.calls)).not.toMatch(/awa/);
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/premium|until|aaaaaaaa/i); // rien à copier
});

test('après une remise à zéro : clé inconnue, la tablette se fait reconnaître à nouveau', async () => {
  mockKiosk.getTablet.mockResolvedValue({ token: TOKEN, keyId: 'vieille' });
  mockKiosk.signTablet.mockResolvedValue({ signature: 's' });
  mockKiosk.attestTablet.mockResolvedValue({ chain: ['c'], idChain: ['i'] });
  mockKiosk.setTablet.mockResolvedValue({});
  server({ state: 'unknown' }, { state: 'active', now: 1, until: 2 });
  expect(await proveTablet()).toBe('active');
});

test('refus : dit une fois, redemandé plus tard, et une panne ne retire rien', async () => {
  mockKiosk.getTablet.mockResolvedValue({ token: TOKEN, keyId: '' });
  mockKiosk.attestTablet.mockResolvedValue({ chain: ['c'], idChain: null });
  mockKiosk.setTablet.mockResolvedValue({});
  server({ state: 'used', now: 1 });
  expect(await proveTablet()).toBe('used');
  expect(await proveTablet()).toBeNull();
  expect(actions()).toEqual(['challenge', 'register']);
  mockKiosk.getTablet.mockResolvedValue({ token: TOKEN, keyId: 'k' });
  mockKiosk.signTablet.mockResolvedValue({ signature: 's' });
  mockKiosk.setTablet.mockClear();
  server();
  expect(await proveTablet()).toBeNull();
  expect(mockKiosk.setTablet).not.toHaveBeenCalled();
  server({ state: 'revoked', now: 1 });
  expect(await proveTablet()).toBe('revoked');
});

test('iPad, site, APK copié sur une tablette ordinaire : rien n’est demandé', async () => {
  mockKiosk.getTablet.mockResolvedValue({ token: '', keyId: '' });
  expect(await proveTablet()).toBeNull();
  native(false);
  mockKiosk.getTablet.mockClear();
  expect(await proveTablet()).toBeNull();
  expect(mockKiosk.getTablet).not.toHaveBeenCalled();
  expect(mockInvoke).not.toHaveBeenCalled();
});

test('pendant les cours, sortir de SeNote est refusé avec l’heure de fin ; jamais ailleurs', async () => {
  mockKiosk.getStatus.mockResolvedValue({ locked: true, until: new Date(2027, 0, 4, 17, 0).getTime() });
  expect(await refuseDuringSchool('Connexion Google')).toBe(true);
  expect(mockToast.mock.calls[0][1].description).toContain('17:00');
  mockKiosk.getStatus.mockResolvedValue({ locked: false });
  expect(await refuseDuringSchool('x')).toBe(false);
  mockKiosk.getStatus.mockRejectedValue(new Error('absent'));
  expect(await refuseDuringSchool('x')).toBe(false);
  native(false);
  expect(await refuseDuringSchool('x')).toBe(false);
});
