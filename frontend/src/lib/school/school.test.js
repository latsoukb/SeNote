/** Horaire de l'école, Premium de la tablette et actions refusées pendant les cours. */
import { setActiveAccount } from '../accountScope';
import { weekDays, weekStart } from '../planning/events';

const mockRpc = jest.fn();
const mockKiosk = { setSchedule: jest.fn(), getTabletClaim: jest.fn(), getStatus: jest.fn() };
const mockToast = jest.fn();
jest.mock('../supabase', () => ({ supabase: { rpc: (...a) => mockRpc(...a) } }));
jest.mock('../../plugins/kiosk', () => ({ Kiosk: { setSchedule: (a) => mockKiosk.setSchedule(a), getTabletClaim: () => mockKiosk.getTabletClaim(), getStatus: () => mockKiosk.getStatus() } }));
jest.mock('sonner', () => ({ toast: (...a) => mockToast(...a) }));
const { loadTimetable, refreshTimetable, schoolClosures, schoolEvents } = require('./timetable');
const { claimTablet } = require('./tablet');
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
  [mockRpc, mockToast, ...Object.values(mockKiosk)].forEach((m) => m.mockReset());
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

test('Premium de la tablette : demandé une fois, redemandé après une panne ou un refus', async () => {
  mockKiosk.getTabletClaim.mockResolvedValue({ token: 'lot', device: 'a'.repeat(64) });
  mockRpc.mockResolvedValue({ data: null, error: { message: 'réseau' } });
  expect(await claimTablet('awa')).toBeNull();
  mockRpc.mockResolvedValue({ data: 'taken' });
  expect(await claimTablet('awa')).toBe('taken');
  expect(await claimTablet('awa')).toBeNull(); // déjà dit
  mockRpc.mockResolvedValue({ data: 'granted' });
  expect(await claimTablet('awa')).toBe('granted');
  const calls = mockRpc.mock.calls.length;
  expect(await claimTablet('awa')).toBeNull();
  expect(mockRpc).toHaveBeenCalledTimes(calls);
  expect(mockRpc).toHaveBeenLastCalledWith('claim_tablet', { p_token: 'lot', p_device: 'a'.repeat(64) });
});

test('APK copié sur une tablette ordinaire : rien n’est demandé', async () => {
  mockKiosk.getTabletClaim.mockResolvedValue({ token: '' });
  expect(await claimTablet('awa')).toBeNull();
  expect(mockRpc).not.toHaveBeenCalled();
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
