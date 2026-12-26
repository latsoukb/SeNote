import {
  MIN_FLOAT_H,
  MIN_FLOAT_W,
  SCREEN_MARGIN,
  clampFloat,
  defaultFloat,
  resizeFromLeft,
  resizeFromCorner,
  resizeFromTop,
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

describe('rotation de l’écran', () => {
  it('une fenêtre trop grande pour le portrait est ramenée dans l’écran', () => {
    const r = clampFloat({ x: 900, y: 600, w: 1000, h: 900 }, 768, 1024);
    expect(r.x + r.w).toBeLessThanOrEqual(768 - SCREEN_MARGIN);
    expect(r.y + r.h).toBeLessThanOrEqual(1024 - SCREEN_MARGIN);
    expect(r.w).toBeGreaterThanOrEqual(MIN_FLOAT_W);
  });
});

describe('redimensionnement par le coin', () => {
  it('change largeur et hauteur, le coin haut gauche ne bouge pas, dans les limites de l’écran', () => {
    expect(resizeFromCorner(win, 50, 40, VW, VH)).toEqual({ x: 300, y: 200, w: 450, h: 440 });
    expect(resizeFromCorner(win, -900, -900, VW, VH)).toEqual({ x: 300, y: 200, w: MIN_FLOAT_W, h: MIN_FLOAT_H });
    expect(resizeFromCorner(win, 900, 900, VW, VH)).toEqual({ x: 300, y: 200, w: VW - SCREEN_MARGIN - 300, h: VH - SCREEN_MARGIN - 200 });
  });
});

test('le cahier se serre à côté du document posé à droite ou à gauche, pas quand il est au milieu', () => {
  const { roomBeside } = require('./geometry');
  expect(roomBeside({ x: 690, y: 60, w: 480, h: 600 }, 1194)).toEqual({ left: 0, right: 504 });
  expect(roomBeside({ x: 8, y: 60, w: 420, h: 600 }, 1194)).toEqual({ left: 428, right: 0 });
  expect(roomBeside({ x: 350, y: 60, w: 480, h: 600 }, 1194)).toEqual({ left: 0, right: 0 });
  expect(roomBeside({ x: 180, y: 60, w: 240, h: 600 }, 430)).toEqual({ left: 0, right: 0 });
});
