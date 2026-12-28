/**
 * Emploi du temps de l'école (`supabase/ecole.sql`, `my_timetable`) : lu en ligne, gardé sur l'appareil, affiché en
 * lecture seule. Sur une tablette d'école, il est aussi confié à Android, qui bloque la tablette pendant les cours.
 */
import { useEffect, useMemo, useState } from 'react';
import { scopedKey } from '../accountScope';
import { isNativeApp } from '../platform';
import { supabase } from '../supabase';
import { Kiosk } from '../../plugins/kiosk';
import { addDays, toISODate } from '../planning/events';

const KEY = () => scopedKey('senote-timetable');
const EVENT = 'senote:timetable';

export const loadTimetable = (userId) => {
  try {
    const t = JSON.parse(localStorage.getItem(KEY()) || 'null');
    return t && t.account === userId && Array.isArray(t.groups) ? t : null;
  } catch {
    return null;
  }
};

/** Relit l'horaire. Sans réseau, celui de l'appareil reste. */
export const refreshTimetable = async (userId) => {
  if (!supabase || !userId) return null;
  const asked = performance.now();
  const { data, error } = await supabase.rpc('my_timetable');
  // Réponse d'un autre compte (changé pendant l'attente), ou serveur plus ancien : rien n'est touché.
  if (error || data?.account !== userId || !Array.isArray(data.groups)) return null;
  const fresh = JSON.stringify(data.groups) !== JSON.stringify(loadTimetable(userId)?.groups);
  try {
    localStorage.setItem(KEY(), JSON.stringify({ account: data.account, groups: data.groups }));
  } catch {
    /* plus de place : Android garde quand même le sien */
  }
  if (fresh) window.dispatchEvent(new Event(EVENT));
  if (isNativeApp()) {
    await Kiosk.setSchedule({ schedule: { ...data, age: Math.round((performance.now() - asked) / 2) } }).catch(() => {});
  }
  return data;
};

const closureOn = (group, iso) => (group.closures || []).find((c) => c.from <= iso && iso <= c.to);

/** Les cours de la semaine, prêts pour l'agenda. Jours sans cours : rien. */
export const schoolEvents = (timetable, monday) =>
  (timetable?.groups || []).flatMap((g) =>
    Array.from({ length: 7 }, (_, i) => toISODate(addDays(monday, i))).flatMap((iso, i) =>
      closureOn(g, iso)
        ? []
        : (g.lessons || [])
            .filter((l) => l.day === i + 1)
            .map((l) => ({
              id: `ecole-${g.id}-${l.day}-${l.start}`,
              title: l.subject,
              kind: 'cours',
              date: iso,
              start: l.start,
              end: l.end,
              weekly: false,
              place: l.room,
              reminder: null,
              school: true,
            }))
    )
  );

/** Vacances et jours libérés de la semaine : « Tabaski ». */
export const schoolClosures = (timetable, monday) => {
  const first = toISODate(monday);
  const last = toISODate(addDays(monday, 6));
  const seen = new Map();
  (timetable?.groups || []).forEach((g) =>
    (g.closures || []).filter((c) => c.from <= last && c.to >= first).forEach((c) => seen.set(c.id, c))
  );
  return [...seen.values()];
};

export const useTimetable = (userId) => {
  const [raw, setRaw] = useState(() => JSON.stringify(loadTimetable(userId)));
  useEffect(() => {
    const update = () => setRaw(JSON.stringify(loadTimetable(userId)));
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, [userId]);
  return useMemo(() => JSON.parse(raw), [raw]);
};
