import { getStrokeBounds } from './shapeGeometry';
import { makeId } from './id';
import { PAGE_W } from './pageDimensions';
import { sendToSenia } from './senia';
import { QuotaError, SeniaServiceError, ByokError } from './senia/publicProvider';

/**
 * Écriture manuscrite → texte (Notes+). Le cadre choisi est dessiné en image (encre noire sur blanc) et
 * lu par SeNia (compte connecté : quota de SeNia, ou clé personnelle). Rien n'est modifié avant que
 * l'utilisateur ait relu et accepté le texte.
 */
export class HandwritingError extends Error {}

const PROMPT =
  'Recopie fidèlement l’écriture manuscrite de cette image, dans sa langue d’origine. ' +
  'Réponds uniquement avec le texte recopié : aucun commentaire, aucune phrase d’introduction, aucun guillemet, ' +
  'aucune mise en forme Markdown. Garde les retours à la ligne. ' +
  'Si rien n’est lisible, réponds exactement : [illisible]';

/** Traits d'écriture dont le centre est dans le cadre (les surligneurs et les formes nettes sont laissés). */
export const strokesInRect = (strokes, rect) =>
  (strokes || []).filter((s) => {
    if (s.type === 'highlighter' || s.shape) return false;
    const b = getStrokeBounds(s);
    if (!b) return false;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    return cx >= rect.x && cx <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h;
  });

export const boundsOfStrokes = (strokes) => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  strokes.forEach((s) => {
    const b = getStrokeBounds(s);
    if (!b) return;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  });
  return Number.isFinite(minX) ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : null;
};

/** Image JPEG des traits (noir sur blanc, 1 000 px au plus, agrandie si l'écriture est petite). */
export const renderStrokesImage = (strokes) => {
  const b = boundsOfStrokes(strokes);
  if (!b) return null;
  const pad = 24;
  const scale = Math.min(3, Math.max(0.5, 1000 / Math.max(b.w + pad * 2, b.h + pad * 2)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(32, Math.round((b.w + pad * 2) * scale));
  canvas.height = Math.max(32, Math.round((b.h + pad * 2) * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#000';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  strokes.forEach((s) => {
    const pts = s.points || [];
    if (!pts.length) return;
    ctx.lineWidth = Math.max(2.2, (s.thickness || 2) * scale * 1.1);
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = (p.x - b.x + pad) * scale;
      const y = (p.y - b.y + pad) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (pts.length === 1) ctx.lineTo((pts[0].x - b.x + pad) * scale + 0.1, (pts[0].y - b.y + pad) * scale);
    ctx.stroke();
  });
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), bounds: b };
};

/** Retire ce que les modèles ajoutent parfois : blocs de code, guillemets, intro. */
export const cleanTranscription = (raw) => {
  let t = String(raw || '').trim();
  t = t.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
  t = t.replace(/^[«"“'`]+\s*/, '').replace(/\s*[»"”'`]+$/, '').trim();
  t = t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s+/gm, '');
  return t;
};

export const isUnreadable = (text) => !text || !text.trim() || /^\[?\s*illisible\s*\]?\.?$/i.test(text.trim());

export const transcribeHandwriting = async (dataUrl, signal) => {
  try {
    const reply = await sendToSenia({ history: [], text: PROMPT, images: [dataUrl], documents: [], level: null, signal });
    const text = cleanTranscription(reply?.text);
    if (isUnreadable(text)) throw new HandwritingError('Je n’arrive pas à lire cette écriture. Essaie avec un cadre plus serré, ou écris plus gros.');
    return text;
  } catch (err) {
    if (err instanceof HandwritingError || err?.name === 'AbortError') throw err;
    if (err instanceof QuotaError) throw new HandwritingError('Tu as utilisé tous tes messages SeNia du jour. Réessaie demain, ou connecte ta clé personnelle dans les réglages de SeNia.');
    if (err instanceof SeniaServiceError || err instanceof ByokError) throw new HandwritingError(err.message);
    throw new HandwritingError('La conversion n’a pas pu se faire. Réessaie.');
  }
};

/** Zone de texte posée à l'endroit de l'écriture ; sa taille suit la hauteur des lignes d'origine. */
export const textBoxForTranscription = (text, bounds, color = '#0F172A') => {
  const lines = Math.max(1, text.split('\n').length);
  const size = Math.round(Math.min(40, Math.max(16, (bounds.h / lines) * 0.62)));
  return {
    id: makeId('t'),
    x: Math.max(0, bounds.x),
    y: Math.max(0, bounds.y),
    text,
    color,
    size,
    width: Math.min(PAGE_W - Math.max(0, bounds.x) - 8, Math.max(160, bounds.w + 40)),
  };
};
