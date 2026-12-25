import { FAQ, SUPPORT_EMAIL } from './support';

describe('aide', () => {
  test('FAQ complète, sans question vide', () => {
    expect(FAQ.length).toBeGreaterThanOrEqual(5);
    FAQ.forEach((item) => {
      expect(item.q.trim().length).toBeGreaterThan(0);
      expect(item.a.trim().length).toBeGreaterThan(0);
    });
  });

  test('adresse de contact vide par défaut (pas de faux contact)', () => {
    expect(SUPPORT_EMAIL === '' || SUPPORT_EMAIL.includes('@')).toBe(true);
  });
});
