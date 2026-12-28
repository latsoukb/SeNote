import { drawPageToCanvas, preloadTemplateImages, seyesLoad } from '../drawPage';
import { PAGE_H, PAGE_W } from '../pageDimensions';
import { inkOn, isDarkPaper } from '../paper';

/**
 * Image de la page affichée, pour « Joindre ma page » (décision 7).
 * - `image` : environ 600 px de large, celle qui partira plus tard au fournisseur ;
 * - `preview` : petite vignette gardée dans la conversation (place limitée sur la tablette).
 * Le texte tapé est dessiné aussi, comme à l'export.
 */
export const render = async (page, width, quality) => {
  await seyesLoad;
  await preloadTemplateImages();
  const height = Math.round((width * PAGE_H) / PAGE_W);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  await drawPageToCanvas(ctx, page, width, height);
  const scale = width / PAGE_W;
  const dark = isDarkPaper(page);
  (page.textBoxes || []).forEach((t) => {
    const size = (t.size || 16) * scale;
    ctx.fillStyle = inkOn(t.color || '#0F172A', dark);
    ctx.font = `${size}px system-ui, sans-serif`;
    if (t.words) {
      t.words.forEach((w) => {
        ctx.fillStyle = inkOn(w.color, dark);
        ctx.font = `${w.size * scale}px system-ui, sans-serif`;
        ctx.fillText(w.t, (t.x + w.dx) * scale, (t.y + w.by) * scale, w.w * scale);
      });
      return;
    }
    (t.text || '').split('\n').forEach((line, i) => {
      ctx.fillText(line, t.x * scale, (t.y + (i + 1) * (t.size || 16) * 1.1) * scale);
    });
  });
  return canvas.toDataURL('image/jpeg', quality);
};

export const snapshotPage = async (page) => ({
  image: await render(page, 600, 0.8),
  preview: await render(page, 240, 0.7),
});
