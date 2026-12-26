/**
 * Écriture vue en direct dans un cahier partagé : le trait en cours (stylo, surligneur, gomme) et le texte
 * qu'on tape sont diffusés pendant qu'on écrit. Ce n'est qu'un aperçu : la vraie donnée suit le chemin
 * habituel (enregistrée, fusionnée, conflits en copie). Perdre un message ici ne perd donc rien.
 *
 * Message : { p: page, t: envoi, g: [morceaux], x: [zones de texte] }
 * Morceau : { s: trait, f: premier point, n: total, q: [[x, y, p?]], m: réglages (si f = 0), w: [écrit le plus
 * ancien, le plus récent], d: fini, c: abandonné }
 */
import { useSyncExternalStore } from 'react';

/** Rythme d'envoi : un lot toutes les 40 ms (plus lent seulement quand beaucoup de monde écrit ou regarde). */
export const LIVE_MS = 40;
/** Le serveur gratuit coupe TOUT le projet au-delà de 100 messages par seconde (envoi et réceptions comptés). */
const BUDGET = 85;
/** Durée sur laquelle un lot reçu est tracé, pour lisser entre deux lots. */
export const SPREAD_MS = 32;

/** `viewers` personnes reçoivent ; `writers` écrivent en même temps (moi compris). */
export const gapFor = (viewers, writers) => Math.max(LIVE_MS, Math.ceil((writers * (viewers + 1) * 1000) / BUDGET));

const now = () => Date.now();

/* ── Mesure ── */
let measuring = false;
try {
  measuring = localStorage.getItem('senote-mesure-direct') === '1';
} catch {
  /* pas de stockage */
}
/** Un relevé par lot affiché : de l'écriture (et de l'envoi) chez l'un à l'image chez l'autre, en ms. */
const record = (sample) => {
  if (!measuring || typeof window === 'undefined') return;
  (window.__senoteDirect || (window.__senoteDirect = [])).push(sample);
};

/* ── Envoi ── */
let sender = null; // { viewers(page) → nombre d'appareils qui regardent ; send(page, message) → parti ou non }
export const setLiveSender = (next) => {
  sender = next;
};

const out = new Map(); // trait → { page, stroke, sent, last, seen, wOld, wNew, done, cancel }
const boxes = new Map(); // zone de texte → { page, box }
const writers = new Map(); // personne → dernier lot reçu
let current = null;
let timer = null;
let lastSend = -Infinity;
let audience = 0;

const activeWriters = () => {
  let n = 1;
  writers.forEach((at, u) => (now() - at < 1000 ? (n += 1) : writers.delete(u)));
  return n;
};

const encode = (points, from) => points.slice(from).map((p) => (p.p === undefined ? [p.x, p.y] : [p.x, p.y, p.p]).map((v) => Math.round(v * 100) / 100));
const decode = (q) => q.map(([x, y, p]) => (p === undefined ? { x, y } : { x, y, p }));

const schedule = () => {
  if (timer || !sender || (!out.size && !boxes.size)) return;
  const wait = lastSend + gapFor(audience, activeWriters()) - now();
  if (wait <= 0) flush();
  else timer = setTimeout(flush, wait);
};

/** Ce qu'il reste à dire d'un trait, ou null. */
const segment = (e, fullAll) => {
  if (e.cancel) return e.sent ? { s: e.id, c: 1 } : null;
  const points = e.stroke.points || [];
  // Forme redressée ou tracé à la règle : les points déjà partis ont changé, tout repart.
  const full = fullAll || points.length < e.sent || (e.sent > 0 && points[e.sent - 1] !== e.last);
  const from = full ? 0 : e.sent;
  if (!e.done && from === points.length) return null;
  const { points: _all, id, ...meta } = e.stroke;
  const at = e.wOld ?? now();
  return { s: id, f: from, n: points.length, q: encode(points, from), ...(from === 0 ? { m: meta } : null), w: [at, Math.max(at, e.wNew ?? at)], ...(e.done ? { d: 1 } : null) };
};

function flush() {
  clearTimeout(timer);
  timer = null;
  if (!sender) return;
  const first = out.values().next().value || boxes.values().next().value;
  if (!first) return;
  const { page } = first;
  const viewers = sender.viewers(page);
  const entries = [...out].filter(([, e]) => e.page === page);
  const texts = [...boxes].filter(([, b]) => b.page === page);
  const drop = () => {
    entries.forEach(([id, e]) => (e.done || e.cancel) && out.delete(id));
    texts.forEach(([id]) => boxes.delete(id));
  };
  // Personne : rien ne part. Le trait en cours repartira entier si quelqu'un arrive.
  if (!viewers) {
    audience = 0;
    drop();
    return;
  }
  const joined = viewers > audience; // un nouveau venu a besoin du début
  audience = viewers;
  const g = [];
  const sentNow = [];
  entries.forEach(([, e]) => {
    const seg = segment(e, joined);
    if (seg) {
      g.push(seg);
      sentNow.push(e);
    }
  });
  if (g.length || texts.length) {
    const message = { p: page, t: now(), g, ...(texts.length ? { x: texts.map(([, b]) => b.box) } : null) };
    lastSend = now();
    if (sender.send(page, message) === false) {
      drop();
      return;
    }
    sentNow.forEach((e) => {
      const points = e.stroke.points || [];
      e.sent = points.length;
      e.last = points[points.length - 1];
      e.wOld = null;
      e.wNew = null;
    });
  }
  drop();
  if (boxes.size || [...out.values()].some((e) => e.done || e.cancel)) schedule(); // d'autres pages attendent
}

/** À chaque image du tracé. `writtenAt` : heure du contact le plus ancien pas encore envoyé. */
export const liveStroke = (page, stroke, writtenAt) => {
  if (!sender || !stroke?.points?.length) return;
  if (current?.id !== stroke.id) {
    current = { id: stroke.id, page, stroke, sent: 0, last: null, seen: 0, wOld: null, wNew: null, done: false, cancel: false };
    out.set(stroke.id, current);
  }
  current.stroke = stroke;
  if (stroke.points.length !== current.seen) {
    current.seen = stroke.points.length;
    current.wOld = current.wOld ?? writtenAt ?? now();
    current.wNew = now();
  }
  out.set(current.id, current);
  schedule();
};

/** Stylet levé : `saved` est le trait enregistré, ou null s'il a été abandonné. */
export const liveStrokeEnd = (saved) => {
  const e = current;
  current = null;
  if (!e) return;
  if (saved && saved.id === e.id) {
    e.stroke = saved;
    e.done = true;
  } else {
    e.cancel = true;
    if (!e.sent) {
      out.delete(e.id);
      return;
    }
  }
  out.set(e.id, e);
  schedule();
};

/** Texte tapé : la boîte entière, au rythme des lots (la dernière frappe part toujours). */
export const liveText = (page, box) => {
  if (!sender) return;
  boxes.set(box.id, { page, box });
  schedule();
};

/* ── Réception ── */
const NONE = [];
const strokes = new Map(); // trait → { id, page, meta, points, shown, from, at, marks, done, expire }
const texts = new Map(); // zone → { page, box, expire }
const dropped = new Set(); // traits déjà arrivés pour de bon : ne jamais les redessiner en aperçu
const listeners = new Set(); // la liste des traits ou des textes a changé
const painters = new Set(); // des points de plus sont à dessiner
let strokeCache = new Map();
let textCache = new Map();
let frame = null;

const changed = () => {
  strokeCache = new Map();
  textCache = new Map();
  listeners.forEach((fn) => fn());
};
const forget = (map, key) => {
  clearTimeout(map.get(key)?.expire);
  if (map.delete(key)) changed();
};
const expireIn = (map, key, entry, ms) => {
  clearTimeout(entry.expire);
  entry.expire = setTimeout(() => forget(map, key), ms);
};

/** Points à tracer maintenant pour un trait reçu (la fin du dernier lot arrive en douceur). */
export const shownStroke = (e) => {
  const count = Math.max(1, Math.round(e.shown));
  if (count >= e.points.length) return { ...e.meta, id: e.id, points: e.points };
  return { ...e.meta, id: e.id, points: e.points.slice(0, count) };
};

const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));

/** Une image : chaque trait avance vers son dernier point reçu. */
const step = () => {
  frame = null;
  let busy = false;
  const painted = [];
  strokes.forEach((e) => {
    if (e.shown >= e.points.length) return;
    const progress = Math.min(1, (now() - e.at + 16) / SPREAD_MS);
    e.shown = Math.max(e.shown, e.from + (e.points.length - e.from) * progress);
    if (e.shown < e.points.length) busy = true;
    // Relevés : le premier point d'un lot est à l'image, puis le dernier.
    e.marks = e.marks.filter((m) => {
      if (!m.first && Math.round(e.shown) > m.f) {
        m.first = true;
        painted.push([m, m.old, 'old']);
      }
      if (Math.round(e.shown) < m.n) return true;
      painted.push([m, m.new, 'new']);
      return false;
    });
  });
  const onScreen = new Set();
  painters.forEach((fn) => fn(onScreen));
  const seen = painted.filter(([m]) => onScreen.has(m.s)); // un trait hors de l'écran ne compte pas
  // L'image est à l'écran à la suivante.
  if (measuring && seen.length) {
    raf(() => seen.forEach(([m, written, point]) => record({ s: m.s, point, written, sent: m.sent, shown: now(), ms: now() - written })));
  }
  if (busy) animate();
};
const animate = () => {
  if (frame === null) frame = raf(step);
};

export const receiveLive = (msg) => {
  if (!msg?.p) return;
  if (msg.u) writers.set(msg.u, now());
  let structure = false;
  (msg.x || []).forEach((box) => {
    const entry = { page: msg.p, box, expire: texts.get(box.id)?.expire };
    texts.set(box.id, entry);
    expireIn(texts, box.id, entry, 1500);
    structure = true;
  });
  (msg.g || []).forEach((seg) => {
    if (!seg.s || dropped.has(seg.s)) return;
    if (seg.c) {
      forget(strokes, seg.s);
      return;
    }
    let e = strokes.get(seg.s);
    if (seg.f > (e?.points.length || 0)) return; // il manque le début : la version enregistrée le rendra
    if (!e) {
      e = { id: seg.s, page: msg.p, meta: {}, points: NONE, shown: 0, from: 0, at: 0, marks: [], done: false };
      strokes.set(seg.s, e);
      structure = true;
    }
    if (seg.f === 0 && seg.m) e.meta = seg.m;
    const points = e.points.slice(0, seg.f);
    points.push(...decode(seg.q || []));
    e.shown = Math.min(e.shown, points.length);
    e.from = e.shown;
    e.at = now();
    e.points = points;
    e.done = Boolean(seg.d);
    if (measuring && seg.w && seg.n > seg.f) e.marks.push({ s: seg.s, f: seg.f, n: seg.n, old: seg.w[0], new: seg.w[1], sent: msg.t });
    // Terminé : on le garde le temps que la version enregistrée arrive.
    expireIn(strokes, seg.s, e, e.done ? 20000 : 30000);
    // La gomme n'est pas dessinée : elle efface à l'affichage (liste à rafraîchir).
    if (e.meta.type === 'erase') structure = true;
  });
  if (structure) changed();
  if (msg.g?.length) animate();
};

/** La version enregistrée est là : l'aperçu disparaît. */
export const settleLive = (id) => {
  dropped.add(id);
  forget(strokes, id);
};
export const clearLive = () => {
  [strokes, texts].forEach((map) => {
    map.forEach((e) => clearTimeout(e.expire));
    map.clear();
  });
  dropped.clear();
  out.clear();
  boxes.clear();
  writers.clear();
  clearTimeout(timer);
  timer = null;
  current = null;
  audience = 0;
  lastSend = -Infinity;
  if (frame !== null) (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout)(frame);
  frame = null;
  changed();
};

/** Traits que les autres écrivent sur une page : la liste (stable tant que rien n'apparaît ni ne part). */
export const liveStrokesAt = (page) => {
  if (!strokeCache.has(page)) {
    const here = [...strokes.values()].filter((e) => e.page === page);
    strokeCache.set(page, here.length ? here : NONE);
  }
  return strokeCache.get(page);
};
export const liveTextsAt = (page) => {
  if (!textCache.has(page)) {
    const here = [...texts.values()].filter((e) => e.page === page).map((e) => e.box);
    textCache.set(page, here.length ? here : NONE);
  }
  return textCache.get(page);
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const onLivePaint = (fn) => {
  painters.add(fn);
  return () => painters.delete(fn);
};
export const useLiveStrokes = (page) => useSyncExternalStore(subscribe, () => liveStrokesAt(page));
export const useLiveTexts = (page) => useSyncExternalStore(subscribe, () => liveTextsAt(page));
