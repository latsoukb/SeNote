import { forgetPayment, pendingPayment, rememberPayment } from './payments';

jest.mock('./supabase', () => ({ supabase: null }));

beforeEach(() => localStorage.clear());

test('paiement en attente : retrouvé pour le même compte seulement', () => {
  rememberPayment('alice', 'sn_1');
  expect(pendingPayment('alice')).toBe('sn_1');
  expect(pendingPayment('bob')).toBeNull();
});

test('paiement en attente : oublié après 24 h ou sur demande', () => {
  rememberPayment('alice', 'sn_1');
  expect(pendingPayment('alice', Date.now() + 25 * 3600 * 1000)).toBeNull();
  forgetPayment();
  expect(pendingPayment('alice')).toBeNull();
});
