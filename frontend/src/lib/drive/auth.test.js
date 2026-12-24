import { setActiveAccount } from '../accountScope';

jest.mock('../edition', () => ({ isPublicEdition: () => true }));
const mockInvoke = jest.fn();
jest.mock('../supabase', () => ({ supabase: { functions: { invoke: (...a) => mockInvoke(...a) } } }));
const { DRIVE_SCOPE, createTokenSource, driveAccount, driveStorageKey, finishConnect, isDriveConnected } = require('./auth');

const state = (n) => btoa(JSON.stringify({ r: 'x', n }));
const back = (extra) => new URLSearchParams({ drive_state: state('n1'), ...extra });
const start = (userId) => localStorage.setItem('senote-drive-pending', JSON.stringify({ userId, verifier: 'v', nonce: 'n1' }));
const tokens = (extra) => ({ data: { access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: DRIVE_SCOPE, ...extra } });

beforeEach(() => {
  localStorage.clear();
  mockInvoke.mockReset();
  setActiveAccount('alice');
});

test('refus sur l’écran Google, ou case Drive décochée : pas connecté, pas reproposé', async () => {
  start('alice');
  expect(await finishConnect(back({ drive_error: 'access_denied' }), 'alice')).toBe('refused');
  expect(driveAccount()).toMatchObject({ prompted: true });
  start('alice');
  mockInvoke.mockResolvedValue(tokens({ scope: 'email' }));
  expect(await finishConnect(back({ drive_code: 'c' }), 'alice')).toBe('refused');
  expect(isDriveConnected()).toBe(false);
});

test('un retour destiné à un autre compte ou rejoué est ignoré', async () => {
  start('alice');
  setActiveAccount('bob');
  expect(await finishConnect(back({ drive_code: 'c' }), 'bob')).toBeNull();
  setActiveAccount('alice');
  mockInvoke.mockResolvedValue(tokens());
  expect(await finishConnect(back({ drive_code: 'c' }), 'alice')).toBe('connected');
  expect(await finishConnect(back({ drive_code: 'c' }), 'alice')).toBeNull();
  expect(mockInvoke).toHaveBeenCalledTimes(1);
});

test('chaque compte SeNote a son Drive ; un accès révoqué demande de reconnecter', async () => {
  start('alice');
  mockInvoke.mockResolvedValue(tokens());
  await finishConnect(back({ drive_code: 'c' }), 'alice');
  const aliceKey = driveStorageKey();
  setActiveAccount('bob');
  expect(isDriveConnected()).toBe(false);
  expect(await createTokenSource()()).toBeNull();
  mockInvoke.mockResolvedValue({ error: { context: { json: async () => ({ error: 'invalid_grant' }) } } });
  await expect(createTokenSource(aliceKey)(true)).rejects.toMatchObject({ kind: 'auth' });
  setActiveAccount('alice');
  expect(driveAccount().needsReconnect).toBe(true);
});
