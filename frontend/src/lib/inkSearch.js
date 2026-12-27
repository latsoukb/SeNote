/**
 * Recherche dans l'écriture : SeNia lit les pages une fois, le texte reste sur l'appareil (IndexedDB, par
 * compte) et la recherche se fait ensuite sans réseau. Le texte tapé se cherche toujours, sans SeNia.
 */
import { scopedKey } from './accountScope';
import { foldText } from './folderTree';
import { countLines, renderStrokesImage } from './handwriting';
import { segmentLines } from './handwritingLayout';
import { runLocal } from './localDb';
import { sendToSenia } from './senia';

const db = () => ({ name: scopedKey('senote-ink-index'), version: 1, stores: ['pages'] });
const value = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
/** Trois images par message côté serveur. */
export const PAGES_PER_MESSAGE = 3;

export const inkOf = (page) => (page?.strokes || []).filter((s) => s.points?.length > 1 && s.type !== 'highlighter' && !s.shape);

/** Change dès qu'un trait est ajouté, effacé ou déplacé. */
export const inkSignature = (page) => {
  let h = 0x811c9dc5;
  const ink = inkOf(page);
  ink.forEach((s) => {
    const p = s.points[0];
    const key = `${s.id}|${s.points.length}|${Math.round(p.x)}|${Math.round(p.y)}`;
    for (let i = 0; i < key.length; i += 1) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  });
  return ink.length ? `${ink.length}-${h.toString(36)}` : '';
};

/** Map identifiant de page → { sig, lines, notebookId }. */
export const loadInkIndex = async () => {
  const rows = (await runLocal(db(), 'pages', 'readonly', (s) => value(s.getAll()))) || [];
  return new Map(rows.map((r) => [r.pageId, r]));
};

/** Pages manuscrites jamais lues, ou modifiées depuis. */
export const pagesToRead = (pages, index) => pages.filter((p) => inkOf(p).length >= 3 && index.get(p.id)?.sig !== inkSignature(p));

const promptFor = (batch) =>
  `Recopie fidèlement l’écriture manuscrite de ${batch.length > 1 ? `ces ${batch.length} images, dans l’ordre` : 'cette image'}, dans sa langue d’origine, sans rien corriger ni résoudre. ` +
  'Avant chaque image, écris une ligne « === 1 === », « === 2 === »… Ensuite, une ligne de texte par ligne manuscrite. ' +
  `Nombre de lignes attendu : ${batch.map((p, i) => `image ${i + 1}, ${countLines(inkOf(p))}`).join(' ; ')}. ` +
  'Aucun commentaire, aucune mise en forme. Si une image est illisible, écris [illisible].';

/** Réponse de SeNia → lignes de chaque page (null : page absente de la réponse). */
export const splitPages = (raw, count) => {
  const out = Array(count).fill(null);
  const text = String(raw || '').replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '');
  const parts = text.split(/^\s*=+\s*(?:image\s*)?(\d+)\s*=+\s*$/im);
  if (parts.length === 1 && count === 1) parts.push('1', text);
  for (let i = 1; i < parts.length; i += 2) {
    const n = Number(parts[i]) - 1;
    if (n < 0 || n >= count) continue;
    out[n] = parts[i + 1].split('\n').map((l) => l.trim()).filter((l) => l && !/^\[?illisible\]?\.?$/i.test(l));
  }
  return out;
};

/** Fait lire les pages par SeNia et garde leur texte. `onProgress(lues)` après chaque message. */
export const readPages = async ({ pages, notebookId, live, signal, onProgress }) => {
  let done = 0;
  for (let i = 0; i < pages.length; i += PAGES_PER_MESSAGE) {
    const batch = pages.slice(i, i + PAGES_PER_MESSAGE);
    const images = batch.map((p) => renderStrokesImage(inkOf(p)).dataUrl);
    const reply = await sendToSenia({ live, history: [], text: promptFor(batch), images, documents: [], level: null, mode: 'lecture', signal });
    const read = splitPages(reply?.text, batch.length);
    const rows = batch.map((p, k) => read[k] && { pageId: p.id, notebookId, sig: inkSignature(p), lines: read[k] }).filter(Boolean);
    if (!rows.length) throw new Error('SeNia n’a pas pu lire ces pages. Réessaie.');
    await runLocal(db(), 'pages', 'readwrite', (s) => rows.forEach((r) => s.put(r, r.pageId)));
    done += rows.length;
    onProgress?.(done);
  }
  return done;
};

const excerptOf = (text, q) => {
  const at = foldText(text).indexOf(q);
  const start = Math.max(0, at - 30);
  return `${start ? '…' : ''}${text.slice(start, at + q.length + 60)}${text.length > at + q.length + 60 ? '…' : ''}`;
};

/** Zone de la ligne trouvée, seulement si SeNia a lu autant de lignes que la page en compte. */
const lineBox = (page, row, i) => {
  if (row.sig !== inkSignature(page)) return null;
  const lines = segmentLines(inkOf(page));
  return lines.length === row.lines.length ? lines[i].box : null;
};

/** [{ pageIndex, pageId, excerpt, ink, box }], dans l'ordre des pages. */
export const searchPages = (pages, index, query) => {
  const q = foldText(query);
  if (q.length < 2) return [];
  return pages.flatMap((page, pageIndex) => {
    const typed = (page.textBoxes || [])
      .filter((t) => foldText(t.text || '').includes(q))
      .map((t) => ({ pageIndex, pageId: page.id, ink: false, excerpt: excerptOf(t.text.replace(/\s+/g, ' '), q), box: { x: t.x, y: t.y, w: t.width || 200, h: t.height || (t.size || 16) * 1.3 * t.text.split('\n').length } }));
    const row = index.get(page.id);
    const ink = (row?.lines || [])
      .map((line, i) => (foldText(line).includes(q) ? { pageIndex, pageId: page.id, ink: true, excerpt: excerptOf(line, q), box: lineBox(page, row, i) } : null))
      .filter(Boolean);
    return [...typed, ...ink];
  });
};

/** Cahiers dont le contenu (écriture lue ou texte tapé) contient la recherche. */
export const notebooksWithText = (notebooks, index, query) => {
  const q = foldText(query);
  if (q.length < 2) return new Set();
  const has = (p) => (p.textBoxes || []).some((t) => foldText(t.text || '').includes(q)) || (index.get(p.id)?.lines || []).some((l) => foldText(l).includes(q));
  return new Set(notebooks.filter((n) => (n.sections || []).some((s) => (s.pages || []).some(has))).map((n) => n.id));
};

/** Oublie les pages qui n'existent plus. */
export const cleanupInkIndex = async (pageIds) => {
  const stale = [...(await loadInkIndex()).keys()].filter((id) => !pageIds.has(id));
  if (stale.length) await runLocal(db(), 'pages', 'readwrite', (s) => stale.forEach((id) => s.delete(id)));
};
