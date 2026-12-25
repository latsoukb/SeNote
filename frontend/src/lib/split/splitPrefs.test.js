import { clampPage, clampProportion, clampZoom, rememberDocument, loadSplitPrefs } from './splitPrefs';

describe('splitPrefs', () => {
  beforeEach(() => localStorage.clear());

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

  it('mémorise les documents récents sans doublon', () => {
    const a = { id: 'a', titre: 'A' };
    const b = { id: 'b', titre: 'B' };
    expect(rememberDocument(rememberDocument([], a), b).map((d) => d.id)).toEqual(['b', 'a']);
    expect(rememberDocument([b, a], a).map((d) => d.id)).toEqual(['a', 'b']);
  });

  it('par défaut : deux panneaux côte à côte (accrochés)', () => {
    const p = loadSplitPrefs();
    expect(p.view).toBe('docked');
    expect(p.float).toBeNull();
    expect(p.proportion).toBe(0.4);
  });

  it('ignore une disposition inconnue ou une fenêtre sans position', () => {
    localStorage.setItem('senote-split-v2', JSON.stringify({ view: 'bizarre', float: { w: 3 } }));
    const p = loadSplitPrefs();
    expect(p.view).toBe('docked');
    expect(p.float).toBeNull();
  });

  it('retrouve une fenêtre flottante enregistrée', () => {
    const float = { x: 10, y: 20, w: 300, h: 400 };
    localStorage.setItem('senote-split-v2', JSON.stringify({ view: 'floating', float }));
    expect(loadSplitPrefs()).toMatchObject({ view: 'floating', float });
  });
});
