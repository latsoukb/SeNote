import {
  DOCK_EDGE,
  MIN_FLOAT_H,
  MIN_FLOAT_W,
  SCREEN_MARGIN,
  clampFloat,
  defaultFloat,
  detachedFloat,
  dividerCollapses,
  edgeAt,
  resizeFromLeft,
  resizeFromTop,
  settleFloat,
} from './geometry';

const VW = 1024;
const VH = 768;
const win = { x: 300, y: 200, w: 400, h: 400 };

describe('fenêtre flottante par défaut', () => {
  it('reste entièrement dans l’écran, en tablette paysage et portrait', () => {
    [
      [VW, VH],
      [768, 1024],
    ].forEach(([w, h]) => {
      const d = defaultFloat(w, h);
      expect(d.x).toBeGreaterThanOrEqual(SCREEN_MARGIN);
      expect(d.x + d.w).toBeLessThanOrEqual(w - SCREEN_MARGIN);
      expect(d.y + d.h).toBeLessThanOrEqual(h - SCREEN_MARGIN);
      expect(d.w).toBeGreaterThanOrEqual(MIN_FLOAT_W);
      expect(d.h).toBeGreaterThanOrEqual(MIN_FLOAT_H);
    });
  });
});

describe('redimensionnement par le haut', () => {
  it('tirer vers le bas réduit la hauteur, le bas reste fixe', () => {
    const r = resizeFromTop(win, 100, VH);
    expect(r.y).toBe(300);
    expect(r.y + r.h).toBe(win.y + win.h);
  });

  it('tirer vers le haut agrandit, sans sortir de l’écran', () => {
    const r = resizeFromTop(win, -1000, VH);
    expect(r.y).toBe(SCREEN_MARGIN);
    expect(r.y + r.h).toBe(win.y + win.h);
  });

  it('ne descend jamais sous la taille minimale', () => {
    const r = resizeFromTop(win, 1000, VH);
    expect(r.h).toBeGreaterThanOrEqual(MIN_FLOAT_H);
    expect(r.y + r.h).toBe(win.y + win.h);
  });
});

describe('redimensionnement par le bord gauche', () => {
  it('tirer vers la droite réduit la largeur, le bord droit reste fixe', () => {
    const r = resizeFromLeft(win, 80, VW);
    expect(r.x + r.w).toBe(win.x + win.w);
    expect(r.w).toBe(win.w - 80);
  });

  it('tirer vers la gauche agrandit, sans sortir de l’écran', () => {
    const r = resizeFromLeft(win, -2000, VW);
    expect(r.x).toBe(SCREEN_MARGIN);
    expect(r.x + r.w).toBe(win.x + win.w);
  });

  it('ne rétrécit jamais sous la largeur minimale', () => {
    const r = resizeFromLeft(win, 5000, VW);
    expect(r.w).toBeGreaterThanOrEqual(MIN_FLOAT_W);
    expect(r.x + r.w).toBe(win.x + win.w);
  });
});

describe('rangement sur un bord', () => {
  it('détecte le bord gauche, le bord droit, et le milieu', () => {
    expect(edgeAt(DOCK_EDGE - 1, VW)).toBe('left');
    expect(edgeAt(VW - DOCK_EDGE + 1, VW)).toBe('right');
    expect(edgeAt(VW / 2, VW)).toBeNull();
  });

  it('lâchée contre un bord : rangée ; lâchée au milieu : flottante', () => {
    expect(settleFloat(win, 5, VW, VH)).toEqual({ view: 'docked', side: 'left' });
    const s = settleFloat(win, 500, VW, VH);
    expect(s.view).toBe('floating');
    expect(s.float.w).toBe(win.w);
  });

  it('le séparateur tiré presque jusqu’au bord range le panneau', () => {
    expect(dividerCollapses(0.05)).toBe(true);
    expect(dividerCollapses(0.4)).toBe(false);
  });

  it('un panneau détaché reste sous le doigt', () => {
    const r = detachedFloat({ x: 500, y: 300 }, { x: 50, y: 20 }, VW, VH);
    expect(r.x).toBe(450);
    expect(r.y + r.h).toBeLessThanOrEqual(VH - SCREEN_MARGIN);
  });
});

describe('rotation de l’écran', () => {
  it('une fenêtre trop grande pour le portrait est ramenée dans l’écran', () => {
    const r = clampFloat({ x: 900, y: 600, w: 1000, h: 900 }, 768, 1024);
    expect(r.x + r.w).toBeLessThanOrEqual(768 - SCREEN_MARGIN);
    expect(r.y + r.h).toBeLessThanOrEqual(1024 - SCREEN_MARGIN);
    expect(r.w).toBeGreaterThanOrEqual(MIN_FLOAT_W);
  });
});
