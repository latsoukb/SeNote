import { dockSide, fitSize, roomForDock } from './layout';

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1440, height: 900 };

test('la même taille sur tous les écrans', () => {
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
