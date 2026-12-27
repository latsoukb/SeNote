import { MAX_WIDTH, MIN_WIDTH, dockSide, fitSize, roomForDock, widthFromCorner } from './layout';

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1440, height: 900 };

test('taille choisie au coin : bornée, et gardée dans l’écran', () => {
  expect(fitSize(LAPTOP, 320)).toEqual({ width: 320, height: 675 });
  expect(fitSize(LAPTOP, 5000).width).toBe(MAX_WIDTH);
  expect(fitSize(LAPTOP, 50).width).toBe(MIN_WIDTH);
  expect(fitSize({ width: 320, height: 568 }, 440).width).toBe(288);
});

test('tirer le coin : il suit la diagonale sans sortir de l’écran', () => {
  const at = { x: 100, y: 20 };
  const tall = { width: 1440, height: 1200 };
  const corner = 100 / 907 * 1912;
  expect(widthFromCorner(240, 100, corner, at, tall)).toBe(340);
  expect(widthFromCorner(240, -500, -500, at, tall)).toBe(MIN_WIDTH);
  expect(widthFromCorner(240, 900, 900, at, tall)).toBe(MAX_WIDTH);
  expect(widthFromCorner(240, 900, 900, at, LAPTOP)).toBe(Math.round((900 - 20 - 8) / (1912 / 907)));
  expect(widthFromCorner(240, 50, 50, at, { width: 844, height: 390 })).toBe(240);
});

test('la même taille par défaut sur tous les écrans', () => {
  for (const screen of [PHONE, LAPTOP, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
    expect(fitSize(screen)).toEqual({ width: 240, height: 506 });
  }
});

describe('place du bouton de couleur', () => {
  const size = fitSize(PHONE);

  test('à côté, et le côté est gardé tant qu’il a sa place', () => {
    expect(dockSide({ x: 1000, y: 64 }, size, LAPTOP)).toBe('left');
    expect(dockSide({ x: 500, y: 64 }, size, LAPTOP, 'right')).toBe('right');
    expect(dockSide({ x: 12, y: 64 }, size, PHONE, 'left')).toBe('right');
  });

  test('sur un petit écran, la coque se décale pour le recevoir', () => {
    const tiny = { width: 320, height: 568 };
    const at = roomForDock({ x: 40, y: 20 }, size, tiny);
    expect(at).toEqual({ x: 44, y: 20 });
    expect(dockSide(at, size, tiny)).toBe('left');
  });
});
