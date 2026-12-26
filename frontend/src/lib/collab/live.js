/**
 * Écriture vue en direct dans un cahier partagé : le trait en cours (et le texte qu'on tape) est diffusé
 * pendant qu'on l'écrit. Ce n'est qu'un aperçu : la vraie donnée suit le chemin habituel (enregistrée,
 * fusionnée, conflits en copie). Perdre un message ici ne perd donc rien.
 */
import { useSyncExternalStore } from 'react';

/**
 * Intervalle entre deux envois, pour UNE personne qui regarde ; multiplié par leur nombre. Le serveur gratuit
 * coupe tout le projet au-delà de 100 messages par seconde (un envoi et chaque réception comptent).
 */
export const LIVE_MS = 70;
let gap = LIVE_MS;
/** Envoie, et règle le rythme sur le nombre de personnes qui reçoivent. Faux : personne. */
const emit = (page, message) => {
  const viewers = sender?.(page, message);
  if (viewers === false) return false;
  gap = LIVE_MS * Math.max(1, viewers || 1);
  return true;
};
const EMPTY = { strokes: [], texts: [] };
const entries = new Map(); // clé → { page, stroke | box, done, timer }
const dropped = new Set(); // traits déjà arrivés pour de bon : ne jamais les redessiner en aperçu
const listeners = new Set();
let snapshots = new Map();

const changed = () => {
  snapshots = new Map();
  listeners.forEach((fn) => fn());
};
const remove = (key) => {
  clearTimeout(entries.get(key)?.timer);
  if (entries.delete(key)) changed();
};
const keep = (key, entry, ms) => {
  clearTimeout(entries.get(key)?.timer);
  entries.set(key, { ...entry, timer: setTimeout(() => remove(key), ms) });
  changed();
};

/* ── Réception ── */
export const receiveLive = (msg) => {
  if (!msg?.p) return;
  if (msg.box) {
    keep(`text:${msg.box.id}`, { page: msg.p, box: msg.box }, 1500);
    return;
  }
  const key = `stroke:${msg.s}`;
  if (!msg.s || dropped.has(msg.s)) return;
  if (msg.cancel) return remove(key);
  const have = entries.get(key)?.stroke?.points || [];
  if (msg.from > have.length) return; // il manque le début : le prochain envoi complet le rendra
  const points = [...have.slice(0, msg.from), ...msg.points];
  // Terminé : on le garde le temps que la version enregistrée arrive.
  keep(key, { page: msg.p, stroke: { ...msg.meta, id: msg.s, points } }, msg.done ? 6000 : 8000);
};
/** La version enregistrée est là : l'aperçu disparaît. */
export const settleLive = (id) => {
  dropped.add(id);
  remove(`stroke:${id}`);
};
export const clearLive = () => {
  entries.forEach((e) => clearTimeout(e.timer));
  entries.clear();
  dropped.clear();
  changed();
};

/** Ce qui s'écrit en ce moment sur une page. */
export const liveAt = (page) => {
  if (!snapshots.has(page)) {
    const here = [...entries.values()].filter((e) => e.page === page);
    snapshots.set(page, here.length ? { strokes: here.filter((e) => e.stroke).map((e) => e.stroke), texts: here.filter((e) => e.box).map((e) => e.box) } : EMPTY);
  }
  return snapshots.get(page);
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useLive = (page) => useSyncExternalStore(subscribe, () => liveAt(page));

/* ── Envoi ── */
let sender = null; // (page, message) → nombre de personnes qui reçoivent, ou faux
export const setLiveSender = (fn) => {
  sender = fn;
};

let current = null; // { page, stroke, sent, last, fullAt, timer }
const flush = (done = false) => {
  if (!current) return;
  clearTimeout(current.timer);
  current.timer = null;
  const { page, stroke } = current;
  const points = stroke.points || [];
  // Forme redressée ou tracé à la règle : tous les points ont changé, on renvoie tout. De temps en temps
  // aussi, pour qui vient d'arriver.
  const full = done || points.length < current.sent || (current.sent && points[current.sent - 1] !== current.last) || Date.now() - current.fullAt > 1000;
  const from = full ? 0 : current.sent;
  if (!done && from === points.length) return;
  const { points: _all, id, ...meta } = stroke;
  if (!emit(page, { p: page, s: id, from, points: points.slice(from), meta, done })) return;
  current.sent = points.length;
  current.last = points[points.length - 1];
  if (full) current.fullAt = Date.now();
};

/** À chaque image du tracé. */
export const liveStroke = (page, stroke) => {
  if (!sender || !stroke?.points) return;
  if (current?.stroke.id !== stroke.id) {
    clearTimeout(current?.timer);
    current = { page, stroke, sent: 0, last: null, fullAt: 0, timer: null };
    flush();
    return;
  }
  current.stroke = stroke;
  if (!current.timer) current.timer = setTimeout(flush, gap);
};
/** Stylet levé : `saved` est le trait enregistré, ou null s'il a été abandonné. */
export const liveStrokeEnd = (saved) => {
  if (!current) return;
  if (saved && saved.id === current.stroke.id) {
    current.stroke = saved;
    flush(true);
  } else {
    emit(current.page, { p: current.page, s: current.stroke.id, cancel: true });
  }
  clearTimeout(current.timer);
  current = null;
};

let textTimer = null;
let textNext = null;
/** Texte tapé : la boîte entière, au plus une fois par intervalle (la dernière frappe part toujours). */
export const liveText = (page, box) => {
  if (!sender) return;
  textNext = { page, box };
  if (textTimer) return;
  const send = () => {
    textTimer = null;
    if (!textNext) return;
    const { page: p, box: b } = textNext;
    textNext = null;
    emit(p, { p, box: b });
    textTimer = setTimeout(send, gap);
  };
  send();
};
