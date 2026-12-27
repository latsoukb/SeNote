/**
 * Réviser un cahier avec SeNia : résumé, fiches ou quiz tirés des pages choisies.
 * Les questions portent sur le cours ; la consigne (REVISION_PROMPT) interdit de résoudre un exercice.
 * Ce qui est préparé reste sur l'appareil, par compte.
 */
import { scopedKey } from '../accountScope';
import { sendToSenia } from './index';
import { render } from './pageSnapshot';

/** Trois images par message côté serveur, deux pages par image. */
export const MAX_REVISION_PAGES = 6;
const MAX_SETS = 40;

export const REVISION_KINDS = {
  resume: { label: 'Résumé', hint: 'L’essentiel en une page' },
  fiches: { label: 'Fiches', hint: 'Question devant, réponse derrière' },
  quiz: { label: 'Quiz', hint: 'Quatre choix, un seul juste' },
};

const PROMPTS = {
  resume:
    'Fais le résumé de ces pages de cours, en Markdown : un titre court, les notions à retenir en listes, puis les définitions ou formules importantes. Une page au plus.',
  fiches:
    'Prépare entre 6 et 12 fiches de révision sur ces pages de cours. Réponds uniquement avec un tableau JSON, sans bloc de code : ' +
    '[{"q":"question courte","r":"réponse en une ou deux phrases"}]',
  quiz:
    'Prépare un quiz de 5 à 10 questions sur ces pages de cours. Réponds uniquement avec un tableau JSON, sans bloc de code : ' +
    '[{"q":"question","choix":["…","…","…","…"],"bon":0,"pourquoi":"explication en une phrase"}] où "bon" est la position (à partir de 0) du seul choix juste.',
};

export class RevisionError extends Error {}

/** Les objets complets d'une réponse JSON, même entourée de texte ou coupée avant la fin. */
export const readObjects = (raw) => {
  const text = String(raw || '');
  const out = [];
  let depth = 0;
  let start = -1;
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '\\') i += 1;
      else if (c === '"') quoted = false;
    } else if (c === '"' && depth) quoted = true;
    else if (c === '{') {
      if (!depth) start = i;
      depth += 1;
    } else if (c === '}' && depth) {
      depth -= 1;
      if (!depth) {
        const chunk = text.slice(start, i + 1);
        try {
          out.push(JSON.parse(chunk));
        } catch {
          try {
            // Formules écrites avec une seule barre oblique (« \frac ») : JSON les refuse.
            out.push(JSON.parse(chunk.replace(/\\(?!["\\/])/g, '\\\\')));
          } catch {
            /* fiche illisible : ignorée */
          }
        }
      }
    }
  }
  return out;
};

const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

const shuffle = (list, random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const parseCards = (raw) =>
  readObjects(raw)
    .map((o) => ({ q: str(o.q), r: str(o.r) }))
    .filter((c) => c.q && c.r)
    .slice(0, 20);

/** Les choix sont mélangés ici : les modèles mettent souvent le bon en premier. */
export const parseQuiz = (raw, random = Math.random) =>
  readObjects(raw)
    .map((o) => {
      const choices = Array.isArray(o.choix) ? o.choix.map(str) : [];
      const good = choices[Number(o.bon)];
      if (!str(o.q) || !good || choices.length < 2 || choices.some((c) => !c) || new Set(choices).size !== choices.length) return null;
      const mixed = shuffle(choices, random);
      return { q: str(o.q), choices: mixed, good: mixed.indexOf(good), why: str(o.pourquoi) };
    })
    .filter(Boolean)
    .slice(0, 15);

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/** Deux pages côte à côte par image. */
const pagesToImages = async (pages) => {
  const out = [];
  for (let i = 0; i < pages.length; i += 2) {
    const shots = [];
    for (const page of pages.slice(i, i + 2)) shots.push(await loadImage(await render(page, 820, 0.85)));
    const canvas = document.createElement('canvas');
    canvas.width = shots.reduce((w, s) => w + s.width, 0);
    canvas.height = shots[0].height;
    const ctx = canvas.getContext('2d');
    let x = 0;
    shots.forEach((s) => {
      ctx.drawImage(s, x, 0);
      x += s.width;
    });
    out.push(canvas.toDataURL('image/jpeg', 0.8));
  }
  return out;
};

/** Demande à SeNia. Renvoie { kind, text } ou { kind, items }. */
export const prepareRevision = async ({ kind, pages, level, live, signal }) => {
  const images = await pagesToImages(pages.slice(0, MAX_REVISION_PAGES));
  const reply = await sendToSenia({ live, history: [], text: PROMPTS[kind], images, documents: [], level, mode: 'revision', signal });
  if (kind === 'resume') {
    const text = str(reply?.text);
    if (!text) throw new RevisionError('SeNia n’a rien trouvé à résumer sur ces pages.');
    return { kind, text, quota: reply.quota };
  }
  const items = kind === 'fiches' ? parseCards(reply?.text) : parseQuiz(reply?.text);
  if (!items.length) throw new RevisionError('SeNia n’a pas trouvé assez de cours sur ces pages. Choisis des pages plus remplies.');
  return { kind, items, quota: reply.quota };
};

/* ── Révisions gardées ── */
const KEY = () => scopedKey('senote-revisions');

const readAll = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY()) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

const writeAll = (list) => {
  for (let keep = MAX_SETS; keep > 0; keep = Math.floor(keep / 2)) {
    try {
      localStorage.setItem(KEY(), JSON.stringify(list.slice(0, keep)));
      return;
    } catch {
      /* stockage plein : on garde les plus récentes */
    }
  }
};

export const listRevisions = (notebookId) => readAll().filter((r) => r.notebookId === notebookId);

export const saveRevision = (revision) => writeAll([revision, ...readAll().filter((r) => r.id !== revision.id)]);

export const deleteRevision = (id) => writeAll(readAll().filter((r) => r.id !== id));

/** Ordre de passage : les fiches pas encore sues d'abord. */
export const cardOrder = (items) =>
  items.map((c, i) => ({ i, known: c.known ? 1 : 0 })).sort((a, b) => a.known - b.known || a.i - b.i).map((x) => x.i);
