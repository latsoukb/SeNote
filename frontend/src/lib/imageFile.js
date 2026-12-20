import { MAX_IMAGE_SIDE } from './pageObjects';

export const MAX_IMAGE_FILE = 20 * 1024 * 1024;
const OK_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

export class ImageFileError extends Error {}

/** Image choisie ou prise à l'appareil photo → data URL réduite (1 600 px), avec sa taille. */
export const prepareImageFile = async (file) => {
  if (!file) throw new ImageFileError('Aucune image choisie.');
  if (!(file.type || '').startsWith('image/') || (file.type && !OK_TYPES.includes(file.type) && file.type !== 'image/svg+xml')) {
    throw new ImageFileError('Ce fichier n’est pas une image que SeNote sait ouvrir (PNG, JPEG, WebP).');
  }
  if (file.size > MAX_IMAGE_FILE) throw new ImageFileError('Cette image est trop lourde (20 Mo au maximum).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new ImageFileError('Cette image est illisible ou abîmée.'));
      el.src = url;
    });
    const ratio = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * ratio));
    const h = Math.max(1, Math.round(img.naturalHeight * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    // Transparence gardée pour PNG, WebP, GIF et SVG ; photos en JPEG.
    const keepAlpha = /png|webp|gif|svg/.test(file.type);
    return { dataUrl: canvas.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.86), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
};
