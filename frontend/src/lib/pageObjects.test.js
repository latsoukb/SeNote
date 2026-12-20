import { PAGE_H, PAGE_W } from './pageDimensions';
import { collectMedia, prepareImport } from './senoteFile';
import { createImageObject, createMask, marginBand, moveObject, resizeObject, setAllMasks } from './pageObjects';

describe('objets de page', () => {
  test('une image est centrée et tient dans la page', () => {
    const im = createImageObject('img:a', 4000, 1000);
    expect(im.w).toBeLessThanOrEqual(PAGE_W * 0.45 + 1e-6);
    expect(im.x + im.w).toBeLessThanOrEqual(PAGE_W);
    expect(im.w / im.h).toBeCloseTo(4, 3);
    const tall = createImageObject('img:b', 500, 3000);
    expect(tall.h).toBeLessThanOrEqual(PAGE_H * 0.4 + 1e-6);
  });
  test('déplacer ou agrandir ne sort jamais de la page, ni sous une taille minimale', () => {
    const o = { x: 100, y: 100, w: 200, h: 100 };
    expect(moveObject(o, -500, 9999)).toMatchObject({ x: 0, y: PAGE_H - 100 });
    const r = resizeObject({ ...o, src: 'x' }, 5000, 5000, true);
    expect(r.x + r.w).toBeLessThanOrEqual(PAGE_W + 1e-6);
    expect(r.y + r.h).toBeLessThanOrEqual(PAGE_H + 1e-6);
    expect(r.w / r.h).toBeCloseTo(2, 3);
    expect(resizeObject(o, -999, -999, false)).toMatchObject({ w: 36, h: 36 });
  });
  test('masquer / révéler tout', () => {
    const masks = [createMask(0), { ...createMask(1), hidden: false }];
    expect(setAllMasks(masks, true).every((m) => m.hidden)).toBe(true);
    expect(setAllMasks(masks, false).every((m) => m.hidden === false)).toBe(true);
  });
  test('la marge occupe un côté, sans changer la page', () => {
    expect(marginBand('right').x + marginBand('right').w).toBe(PAGE_W);
    expect(marginBand('left').x).toBe(0);
    expect(marginBand(undefined)).toBeNull();
  });
  test('les images de page suivent le cahier dans un fichier .senote', () => {
    const nb = { id: 'n', title: 'T', sections: [{ id: 's', pages: [{ id: 'p', images: [{ id: 'im1', src: 'img:abc', x: 1, y: 2, w: 3, h: 4 }, { id: 'im2', src: 'img:absente', x: 0, y: 0, w: 5, h: 5 }], masks: [createMask(0)], margin: 'right' }] }] };
    expect(collectMedia(nb).images.sort()).toEqual(['abc', 'absente']);
    const media = new Map([['media/img-abc', { blob: new Blob(['x']) }]]);
    const { notebook, images } = prepareImport({ notebook: nb, media });
    const page = notebook.sections[0].pages[0];
    expect(images).toHaveLength(1);
    expect(page.images).toHaveLength(1); // l'image absente du fichier est retirée, pas la page
    expect(page.images[0].src).toBe(`img:${images[0][0]}`);
    expect(page.masks).toHaveLength(1);
    expect(page.margin).toBe('right');
  });
});
