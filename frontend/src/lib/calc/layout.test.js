import { dockSide, fitSize, roomForDock, stepScale } from './layout';

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 820, height: 1180 };
const LAPTOP = { width: 1440, height: 900 };

describe('taille de la calculatrice', () => {
  test('la taille par défaut ne change pas', () => {
    expect(fitSize(PHONE).width).toBe(358);
    expect(fitSize(TABLET).width).toBe(372);
    expect(fitSize({ width: 1280, height: 800 }).width).toBe(364);
    expect(fitSize({ width: 320, height: 568 }).width).toBe(280);
    expect(fitSize({ width: 844, height: 390 }).width).toBe(280);
  });

  test('réduite ou agrandie, sans sortir de l’écran', () => {
    expect(fitSize(TABLET, 0.8).width).toBe(298);
    expect(fitSize(TABLET, 1.5).width).toBe(544);
    expect(fitSize(PHONE, 1.5)).toMatchObject({ width: 358, scale: 1, canGrow: false, canShrink: true });
    expect(fitSize(PHONE, 0.6)).toMatchObject({ width: 220, canShrink: false, canGrow: true });
  });

  test('de cran en cran, chaque appui change la taille jusqu’au bout', () => {
    for (const screen of [PHONE, TABLET, LAPTOP, { width: 320, height: 568 }]) {
      for (const [direction, can] of [[-1, 'canShrink'], [1, 'canGrow']]) {
        let size = fitSize(screen);
        for (let i = 0; size[can]; i += 1) {
          const next = fitSize(screen, stepScale(size.scale, direction));
          expect(Math.sign(next.width - size.width)).toBe(direction);
          size = next;
          expect(i).toBeLessThan(12);
        }
      }
    }
  });
});

describe('place des réglages', () => {
  const size = fitSize(PHONE);

  test('à côté quand il y a de la place, et le côté est gardé', () => {
    expect(dockSide({ x: 1000, y: 64 }, fitSize(LAPTOP), LAPTOP)).toBe('left');
    expect(dockSide({ x: 500, y: 64 }, fitSize(LAPTOP), LAPTOP, 'right')).toBe('right');
  });

  test('sur un téléphone, la coque se décale pour les recevoir dessous ou dessus', () => {
    const at = roomForDock({ x: 12, y: 48 }, size, PHONE);
    expect(dockSide(at, size, PHONE)).toBe('above');
    expect(dockSide(roomForDock({ x: 12, y: 20 }, size, PHONE), size, PHONE)).toBe('below');
  });

  test('écran sans aucune place : sur l’arête', () => {
    const tiny = { width: 320, height: 568 };
    const at = { x: 20, y: 20 };
    expect(roomForDock(at, fitSize(tiny), tiny)).toEqual(at);
    expect(dockSide(at, fitSize(tiny), tiny)).toBe('corner');
  });
});
