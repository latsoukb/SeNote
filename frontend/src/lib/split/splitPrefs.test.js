import { clampPage, clampPip, clampProportion, clampZoom, defaultPip, rememberDocument } from './splitPrefs';

describe('splitPrefs', () => {
  it('borne la proportion entre 25 % et 75 %', () => {
    expect(clampProportion(0.1)).toBe(0.25);
    expect(clampProportion(0.9)).toBe(0.75);
    expect(clampProportion(0.5)).toBe(0.5);
    expect(clampProportion(NaN)).toBe(0.4);
  });
  it('borne le zoom et la page', () => {
    expect(clampZoom(10)).toBe(4);
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampPage(9, 6)).toBe(5);
    expect(clampPage(-2, 6)).toBe(0);
    expect(clampPage(3, 0)).toBe(0);
  });
  it('garde la fenêtre flottante dans l’écran', () => {
    const r = clampPip({ x: -50, y: 2000, w: 5000, h: 10, dock: null }, 800, 1200);
    expect(r.x).toBeGreaterThanOrEqual(8);
    expect(r.x + r.w).toBeLessThanOrEqual(800);
    expect(r.y + r.h).toBeLessThanOrEqual(1200);
    expect(r.h).toBeGreaterThanOrEqual(220);
    const d = defaultPip(800, 1200);
    expect(d.x + d.w).toBeLessThanOrEqual(800);
  });
  it('mémorise les documents récents sans doublon', () => {
    const a = { id: 'a', titre: 'A' };
    const b = { id: 'b', titre: 'B' };
    expect(rememberDocument(rememberDocument([], a), b).map((d) => d.id)).toEqual(['b', 'a']);
    expect(rememberDocument([b, a], a).map((d) => d.id)).toEqual(['a', 'b']);
  });
});
