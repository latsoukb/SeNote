import { DEFAULT_PREFS, clampPosition, loadPrefs, sanitizePrefs, savePrefs } from './prefs';

const memory = () => {
  const store = {};
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
  };
};

describe('préférences de la calculatrice', () => {
  test('valeurs absentes : défauts', () => {
    expect(loadPrefs(memory())).toEqual(DEFAULT_PREFS);
  });

  test('JSON corrompu : défauts, sans exception', () => {
    const s = memory();
    s.setItem('senote-calc-prefs', '{pas du json');
    expect(loadPrefs(s)).toEqual(DEFAULT_PREFS);
  });

  test('valeurs inconnues remplacées par les défauts', () => {
    const p = sanitizePrefs({ palette: 'néon', unit: 'TURN', format: 'hex', x: 'abc', y: 12.6, mode: 'STAT' });
    expect(p.palette).toBe(DEFAULT_PREFS.palette);
    expect(p.unit).toBe(DEFAULT_PREFS.unit);
    expect(p.format).toBe(DEFAULT_PREFS.format);
    expect(p.x).toBeNull();
    expect(p.y).toBe(13);
    expect(p.mode).toBe('STAT');
  });

  test('aller-retour de sauvegarde', () => {
    const s = memory();
    savePrefs({ ...DEFAULT_PREFS, palette: 'turquoise', unit: 'RAD', format: 'sci3', x: 40, y: 80 }, s);
    expect(loadPrefs(s)).toMatchObject({ palette: 'turquoise', unit: 'RAD', format: 'sci3', x: 40, y: 80 });
  });

  test('stockage indisponible : pas d’exception', () => {
    const broken = { setItem: () => { throw new Error('plein'); }, getItem: () => { throw new Error('bloqué'); } };
    expect(() => savePrefs(DEFAULT_PREFS, broken)).not.toThrow();
    expect(loadPrefs(broken)).toEqual(DEFAULT_PREFS);
  });

  test('position ramenée dans l’écran', () => {
    const size = { width: 344, height: 500 };
    const view = { width: 1024, height: 768 };
    expect(clampPosition({ x: 900, y: 700 }, size, view)).toEqual({ x: 680, y: 268 });
    expect(clampPosition({ x: -20, y: -5 }, size, view)).toEqual({ x: 0, y: 0 });
    expect(clampPosition({ x: 10, y: 10 }, size, { width: 200, height: 200 })).toEqual({ x: 0, y: 0 });
  });
});
