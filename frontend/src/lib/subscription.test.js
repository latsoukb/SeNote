import { subscriptionSummary } from './subscription';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const FUTURE = '2027-03-01T00:00:00Z';
const PAST = '2026-11-01T00:00:00Z';

describe('subscriptionSummary', () => {
  test('gratuit sans profil', () => {
    expect(subscriptionSummary(null, NOW)).toMatchObject({ state: 'free', canRenew: false });
    expect(subscriptionSummary({ plan: 'free', premium_until: null }, NOW)).toMatchObject({ state: 'free', canRenew: false });
  });

  test('mensuel actif : échéance affichée, renouvelable', () => {
    const s = subscriptionSummary({ plan: 'monthly', premium_until: FUTURE }, NOW);
    expect(s.state).toBe('active');
    expect(s.title).toBe('Premium mensuel');
    expect(s.detail).toContain('Échéance');
    expect(s.detail).toContain('2027');
    expect(s.canRenew).toBe(true);
  });

  test('annuel actif', () => {
    expect(subscriptionSummary({ plan: 'yearly', premium_until: FUTURE }, NOW).title).toBe('Premium annuel');
  });

  test('abonnement expiré : renouvelable, données rassurantes', () => {
    const s = subscriptionSummary({ plan: 'yearly', premium_until: PAST }, NOW);
    expect(s.state).toBe('expired');
    expect(s.canRenew).toBe(true);
    expect(s.detail).toContain('Tes cahiers sont toujours là');
  });

  test('à vie : jamais expiré, pas de renouvellement', () => {
    const s = subscriptionSummary({ plan: 'lifetime', premium_until: null }, NOW);
    expect(s).toMatchObject({ state: 'lifetime', canRenew: false });
  });

  test('mensuel sans date : échéance inconnue, pas actif', () => {
    expect(subscriptionSummary({ plan: 'monthly', premium_until: null }, NOW).state).toBe('expired');
  });
});
