/**
 * Emploi du temps : cours et programmes ajoutés par l'élève, gardés sur l'appareil.
 * L'horaire de l'école est à part (`lib/school/timetable.js`).
 * Une date est « AAAA-MM-JJ » et une heure « HH:MM », en heure locale.
 */
import { useEffect, useState } from 'react';
import { scopedKey } from '../accountScope';

export const KINDS = [
  { id: 'cours', label: 'Cours', color: '#2563EB' },
  { id: 'revision', label: 'Révision', color: '#16A34A' },
  { id: 'devoir', label: 'Devoir ou examen', color: '#DC2626' },
  { id: 'autre', label: 'Autre', color: '#7556CC' },
];
export const kindOf = (id) => KINDS.find((k) => k.id === id) || KINDS[0];

export const REMINDERS = [
  { value: null, label: 'Aucun rappel' },
  { value: 0, label: 'À l’heure' },
  { value: 10, label: '10 minutes avant et à l’heure' },
  { value: 30, label: '30 minutes avant et à l’heure' },
  { value: 60, label: '1 heure avant et à l’heure' },
  { value: 1440, label: 'La veille et à l’heure' },
];

const pad = (n) => String(n).padStart(2, '0');
export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISODate = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Lundi de la semaine de `d`. */
export const weekStart = (d) => addDays(d, -((d.getDay() + 6) % 7));
export const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
export const hhmm = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && toISODate(fromISODate(v)) === v;
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Message d'erreur en français, ou null si l'événement est enregistrable. */
export const eventError = (e) => {
  if (!e?.title?.trim()) return 'Donne un titre.';
  if (!isDate(e.date)) return 'Choisis une date.';
  if (!isTime(e.start) || !isTime(e.end)) return 'Choisis les heures de début et de fin.';
  if (minutesOf(e.end) <= minutesOf(e.start)) return 'La fin doit être après le début.';
  return null;
};

export const sanitizeEvents = (raw) =>
  (Array.isArray(raw) ? raw : [])
    .filter((e) => e?.id && !eventError(e))
    .map((e) => ({
      id: String(e.id),
      title: e.title.trim().slice(0, 80),
      kind: kindOf(e.kind).id,
      date: e.date,
      start: e.start,
      end: e.end,
      weekly: Boolean(e.weekly),
      place: String(e.place || '').slice(0, 60),
      reminder: REMINDERS.some((r) => r.value === e.reminder) ? e.reminder : null,
    }));

/** L'événement a-t-il lieu ce jour ? Un événement hebdomadaire commence à sa date. */
export const occursOn = (event, iso) =>
  event.date === iso || (event.weekly && iso > event.date && fromISODate(iso).getDay() === fromISODate(event.date).getDay());

/** Les 7 jours de la semaine avec leurs événements, triés par heure. */
export const weekDays = (events, monday) =>
  Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const iso = toISODate(date);
    const list = events
      .filter((e) => occursOn(e, iso))
      .sort((a, b) => minutesOf(a.start) - minutesOf(b.start) || minutesOf(a.end) - minutesOf(b.end));
    return { date, iso, events: list };
  });

/** Événements qui se chevauchent : côte à côte. Ajoute `col` et `cols`. */
export const layoutDay = (events) => {
  const out = [];
  let group = [];
  let ends = []; // fin de chaque colonne du groupe
  const flush = () => {
    group.forEach((g) => out.push({ ...g, cols: ends.length }));
    group = [];
    ends = [];
  };
  events.forEach((e) => {
    const start = minutesOf(e.start);
    if (ends.length && ends.every((end) => end <= start)) flush();
    let col = ends.findIndex((end) => end <= start);
    if (col < 0) col = ends.length;
    ends[col] = minutesOf(e.end);
    group.push({ ...e, col });
  });
  flush();
  return out;
};

const KEY = () => scopedKey('senote-planning');
const EVENT = 'senote:planning';

export const loadEvents = () => {
  try {
    return sanitizeEvents(JSON.parse(localStorage.getItem(KEY()) || '[]'));
  } catch {
    return [];
  }
};

/** Faux si l'appareil n'a plus de place. */
export const saveEvents = (events) => {
  try {
    localStorage.setItem(KEY(), JSON.stringify(sanitizeEvents(events)));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(EVENT));
  return true;
};

export const usePlanning = () => {
  const [events, setEvents] = useState(loadEvents);
  useEffect(() => {
    const update = () => setEvents(loadEvents());
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return events;
};

/**
 * Minute à mettre en haut de la grille à l'ouverture : l'heure actuelle (un peu
 * d'avance au-dessus), sans couper l'événement en cours, et en descendant juste
 * assez pour montrer le prochain si l'heure actuelle reste visible.
 * `events` : ceux du jour ; `visibleMin` : minutes visibles sans défiler.
 */
export const agendaTopMinute = (events, nowMin, visibleMin) => {
  const focus = events
    .map((e) => ({ start: minutesOf(e.start), end: minutesOf(e.end) }))
    .filter((e) => e.end > nowMin)
    .sort((a, b) => a.start - b.start)[0];
  let top = nowMin - Math.min(60, visibleMin / 4);
  if (focus && focus.start < top) top = Math.max(focus.start - 15, nowMin - visibleMin + 30);
  else if (focus) top = Math.max(top, Math.min(focus.end - visibleMin, focus.start - 15, nowMin - 10));
  return Math.max(0, Math.round(top));
};
