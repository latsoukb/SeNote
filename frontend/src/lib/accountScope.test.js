const load = (edition) => {
  jest.resetModules();
  process.env.REACT_APP_EDITION = edition;
  return require('./accountScope');
};

describe('séparation des comptes', () => {
  beforeEach(() => localStorage.clear());
  afterAll(() => {
    delete process.env.REACT_APP_EDITION;
  });

  test('le premier compte garde les clés d’origine, un autre compte a les siennes', () => {
    const scope = load('public');
    scope.setActiveAccount('u1');
    expect(scope.scopedKey('senote-data-v3')).toBe('senote-data-v3');
    scope.setActiveAccount('u2');
    expect(scope.scopedKey('senote-data-v3')).toBe('senote-data-v3:u2');
    expect(scope.scopedKey('senote-byok')).toBe('senote-byok:u2');
    scope.setActiveAccount('u1');
    expect(scope.scopedKey('senote-data-v3')).toBe('senote-data-v3');
  });

  test('le propriétaire est mémorisé : il survit au rechargement', () => {
    let scope = load('public');
    scope.setActiveAccount('u1');
    scope = load('public');
    scope.setActiveAccount('u2');
    expect(scope.scopedKey('x')).toBe('x:u2');
  });

  test('édition école : sans compte les clés d’origine, avec des comptes la même séparation', () => {
    const scope = load('school');
    scope.setActiveAccount(null);
    expect(scope.scopedKey('senote-data-v3')).toBe('senote-data-v3');
    expect(localStorage.getItem('senote-device-owner')).toBeNull();
    scope.setActiveAccount('u1');
    expect(scope.scopedKey('senote-data-v3')).toBe('senote-data-v3');
    scope.setActiveAccount('u2');
    expect(scope.scopedKey('senote-data-v3')).toBe('senote-data-v3:u2');
  });
});
