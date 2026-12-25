import { getStrokeBounds } from './shapeGeometry';
import { makeId } from './id';
import { layoutTranscription, segmentLines } from './handwritingLayout';
import { sendToSenia } from './senia';
import { QuotaError, SeniaServiceError, ByokError } from './senia/publicProvider';

/**
 * Écriture manuscrite → texte (Notes+). Les traits choisis au lasso sont dessinés en image (encre noire sur blanc) et
 * lus par SeNia (compte connecté : quota de SeNia, ou clé personnelle). Rien n'est modifié avant que
 * l'utilisateur ait relu et accepté le texte.
 */
export class HandwritingError extends Error {}

const PROMPT =
  'Recopie fidèlement l’écriture manuscrite de cette image, dans sa langue d’origine. ' +
  'Réponds uniquement avec le texte recopié : aucun commentaire, aucune phrase d’introduction, aucun guillemet, ' +
  'aucune mise en forme Markdown. ' +
  'Si rien n’est lisible, réponds exactement : [illisible]';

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

/** Le nombre de lignes vient des traits, pas du modèle : aucun retour à la ligne ajouté. */
export const promptFor = (lineCount) =>
  `${PROMPT} ${
    lineCount > 1
      ? `L’écriture compte ${lineCount} lignes : réponds avec exactement ${lineCount} lignes, une par ligne manuscrite.`
      : 'L’écriture tient sur une seule ligne : réponds sur une seule ligne, sans retour à la ligne.'
  }`;

export const countLines = (strokes) => segmentLines(strokes).length;

export const transcribeHandwriting = async (dataUrl, signal, lineCount = 1) => {
  try {
    const reply = await sendToSenia({ history: [], text: promptFor(lineCount), images: [dataUrl], documents: [], level: null, signal });
    let text = cleanTranscription(reply?.text);
    if (lineCount <= 1) text = text.replace(/\s*\n\s*/g, ' ');
    if (isUnreadable(text)) throw new HandwritingError('Je n’arrive pas à lire cette écriture. Essaie avec un cadre plus serré, ou écris plus gros.');
    return text;
  } catch (err) {
    if (err instanceof HandwritingError || err?.name === 'AbortError') throw err;
    if (err instanceof QuotaError) throw new HandwritingError('Tu as utilisé tous tes messages SeNia du jour. Réessaie demain, ou connecte ta clé personnelle dans les réglages de SeNia.');
    if (err instanceof SeniaServiceError || err instanceof ByokError) throw new HandwritingError(err.message);
    throw new HandwritingError('La conversion n’a pas pu se faire. Réessaie.');
  }
};

/** Zone de texte posée sur l'écriture : même place, mêmes lignes, taille et couleur de chaque mot. */
export const textBoxForTranscription = (text, strokes) => {
  const box = layoutTranscription(text, strokes);
  return box && { id: makeId('t'), nowrap: true, ...box };
};
