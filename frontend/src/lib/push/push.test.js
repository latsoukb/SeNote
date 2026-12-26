jest.mock('../edition', () => ({ isPublicEdition: () => mockPublic }));
jest.mock('../friends/api', () => ({ savePushSubscription: jest.fn(), removePushSubscription: jest.fn() }));
let mockPublic = true;

const { pushState, syncPush, enablePush } = require('./push');
const api = require('../friends/api');

const setup = (permission) => {
  localStorage.clear();
  window.PushManager = function PushManager() {};
  window.Notification = { permission, requestPermission: jest.fn(async () => permission) };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: jest.fn() } });
};

test('jamais en école : rien à proposer, aucun service worker', async () => {
  mockPublic = false;
  setup('granted');
  localStorage.setItem('senote-push', 'on');
  expect(pushState()).toBe('unsupported');
  await syncPush();
  await enablePush();
  expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
  expect(window.Notification.requestPermission).not.toHaveBeenCalled();
  mockPublic = true;
});

test('permission donnée pour autre chose : aucun abonnement sans accord pour les messages', async () => {
  setup('granted');
  expect(pushState()).toBe('off');
  await syncPush();
  expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
  expect(api.savePushSubscription).not.toHaveBeenCalled();
});

test('refus : état bloqué, rien d’enregistré', async () => {
  setup('denied');
  expect(pushState()).toBe('denied');
  expect(await enablePush()).toBe('denied');
  expect(api.savePushSubscription).not.toHaveBeenCalled();
});
