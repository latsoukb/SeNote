import { clampPage, clampZoom, rememberDocument, loadSplitPrefs } from './splitPrefs';

describe('splitPrefs', () => {
  beforeEach(() => localStorage.clear());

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

  it('par défaut : aucune place enregistrée pour la fenêtre', () => {
    expect(loadSplitPrefs().float).toBeNull();
  });

  it('ignore une fenêtre sans position', () => {
    localStorage.setItem('senote-split-v2', JSON.stringify({ float: { w: 3 } }));
    expect(loadSplitPrefs().float).toBeNull();
  });

  it('retrouve la place de la fenêtre, même enregistrée par une version à panneau', () => {
    const float = { x: 10, y: 20, w: 300, h: 400 };
    localStorage.setItem('senote-split-v2', JSON.stringify({ view: 'docked', float }));
    expect(loadSplitPrefs().float).toEqual(float);
  });
});
