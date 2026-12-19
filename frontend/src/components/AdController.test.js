import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

const mockState = { user: { id: 'u1' }, premium: false, profileKnown: true };
const mockLoc = { pathname: '/', search: '' };
const mockShow = jest.fn(() => Promise.resolve('shown'));
let mockStateListener = null;

jest.mock('react-router-dom', () => ({ useLocation: () => mockLoc }), { virtual: true });
jest.mock('../lib/edition', () => ({ isPublicEdition: () => true, isSchoolEdition: () => false }));
jest.mock('../lib/platform', () => ({ isNativeApp: () => true }));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: mockState.user }) }));
jest.mock('../context/EntitlementContext', () => ({ useEntitlement: () => ({ premium: mockState.premium, profileKnown: mockState.profileKnown }) }));
jest.mock('../lib/ads/admob', () => ({ showInterstitial: (...a) => mockShow(...a) }));
jest.mock('@capacitor/app', () => ({
  App: { addListener: jest.fn(async (_evt, cb) => { mockStateListener = cb; return { remove: jest.fn() }; }) },
}));

const AdController = require('./AdController').default;
const { MIN_GAP_MS } = require('../lib/ads/policy');
const KEY = 'senote-ads-v1';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const roots = [];
const tree = () => <AdController />;
const mount = (path = '/') => {
  const [pathname, search = ''] = path.split('?');
  mockLoc.pathname = pathname;
  mockLoc.search = search ? `?${search}` : '';
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  act(() => root.render(tree()));
  return { rerender: () => act(() => root.render(tree())) };
};
const advance = async (ms) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};
const lastActive = (ms) => localStorage.setItem(KEY, JSON.stringify({ lastActiveAt: ms }));

describe('AdController', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T12:00:00Z'));
    localStorage.clear();
    mockStateListener = null;
    require('@capacitor/app').App.addListener.mockImplementation(async (_evt, cb) => {
      mockStateListener = cb;
      return { remove: jest.fn() };
    });
    mockShow.mockReset();
    mockShow.mockImplementation(() => Promise.resolve('shown'));
    Object.assign(mockState, { user: { id: 'u1' }, premium: false, profileKnown: true });
  });
  afterEach(() => {
    roots.splice(0).forEach((r) => act(() => r.unmount()));
    jest.useRealTimers();
  });

  test('gratuit, ouvert il y a plus de 30 min : une pub après la pause d’installation', async () => {
    lastActive(Date.now() - MIN_GAP_MS - 60_000);
    mount();
    await advance(1000);
    expect(mockShow).not.toHaveBeenCalled(); // la Bibliothèque s'installe d'abord
    await advance(1500);
    expect(mockShow).toHaveBeenCalledTimes(1);
    await advance(30_000);
    expect(mockShow).toHaveBeenCalledTimes(1); // jamais deux pour la même ouverture
  });

  test('Premium : aucune pub, jamais', async () => {
    mockState.premium = true;
    lastActive(Date.now() - 5 * MIN_GAP_MS);
    mount();
    await advance(15_000);
    expect(mockShow).not.toHaveBeenCalled();
  });

  test('statut inconnu au lancement puis Premium confirmé : aucune pub', async () => {
    mockState.profileKnown = false;
    lastActive(Date.now() - 5 * MIN_GAP_MS);
    const view = mount();
    await advance(4000);
    expect(mockShow).not.toHaveBeenCalled();
    Object.assign(mockState, { profileKnown: true, premium: true });
    view.rerender();
    await advance(5000);
    expect(mockShow).not.toHaveBeenCalled();
  });

  test('première utilisation, ou ouverte il y a moins de 30 minutes : aucune pub', async () => {
    mount();
    await advance(15_000);
    expect(mockShow).not.toHaveBeenCalled();
    jest.clearAllTimers();
    lastActive(Date.now() - 10 * 60_000);
    mount();
    await advance(15_000);
    expect(mockShow).not.toHaveBeenCalled();
  });

  test('ouverture directement dans un cahier ou dans SeNia : aucune pub', async () => {
    lastActive(Date.now() - 5 * MIN_GAP_MS);
    mount('/notebook/abc');
    await advance(15_000);
    expect(mockShow).not.toHaveBeenCalled();
    lastActive(Date.now() - 5 * MIN_GAP_MS);
    mount('/?view=senia');
    await advance(15_000);
    expect(mockShow).not.toHaveBeenCalled();
  });

  test('retour au premier plan : seulement après 30 min d’absence', async () => {
    lastActive(Date.now() - 5 * MIN_GAP_MS);
    mount();
    await advance(3000);
    expect(mockShow).toHaveBeenCalledTimes(1);
    await act(async () => mockStateListener({ isActive: false }));
    await advance(10 * 60_000);
    await act(async () => mockStateListener({ isActive: true }));
    await advance(5000);
    expect(mockShow).toHaveBeenCalledTimes(1); // 10 min : trop tôt
    await act(async () => mockStateListener({ isActive: false }));
    await advance(MIN_GAP_MS + 60_000);
    await act(async () => mockStateListener({ isActive: true }));
    await advance(3000);
    expect(mockShow).toHaveBeenCalledTimes(2);
  });

  test('boîte de dialogue ouverte : on attend qu’elle se ferme', async () => {
    lastActive(Date.now() - 5 * MIN_GAP_MS);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);
    mount();
    await advance(4000);
    expect(mockShow).not.toHaveBeenCalled();
    dialog.remove();
    await advance(1000);
    expect(mockShow).toHaveBeenCalledTimes(1);
  });
});
