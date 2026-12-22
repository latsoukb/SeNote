/** Quand prévenir : calcul des rappels, sans rien planifier. */
import { addDays, fromISODate, minutesOf, toISODate } from './events';

/** Identifiant entier stable (les notifications Android l'exigent). */
export const notificationId = (eventId) => {
  let h = 0;
  for (const c of String(eventId)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) || 1;
};

const at = (iso, minutes) => {
  const d = fromISODate(iso);
  d.setHours(0, minutes, 0, 0);
  return d;
};

/** Prochain rappel (strictement après `now`) d'un événement, ou null. */
export const nextReminder = (event, now = new Date()) => {
  if (event.reminder == null) return null;
  const minutes = minutesOf(event.start) - event.reminder;
  if (!event.weekly) {
    const d = at(event.date, minutes);
    return d > now ? d : null;
  }
  const first = fromISODate(event.date);
  const today = fromISODate(toISODate(now));
  let day = first > today ? first : addDays(first, Math.floor((today - first) / 86400000 / 7) * 7);
  for (let i = 0; i < 4; i += 1) {
    const d = at(toISODate(day), minutes);
    if (d > now) return d;
    day = addDays(day, 7);
  }
  return null;
};

const clock = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export const reminderText = (event) => {
  const start = at(event.date, minutesOf(event.start));
  const when = event.reminder === 1440 ? `demain à ${clock(start)}` : `à ${clock(start)}`;
  return { title: event.title, body: [`Commence ${when}`, event.place].filter(Boolean).join(' · ') };
};

/**
 * Ce qu'il faut confier à Android. Un cours hebdomadaire dont le premier rappel tombe dans les
 * 7 jours se répète tout seul (`on`) ; sinon une seule échéance (`at`), reprise au prochain lancement.
 */
export const nativeSchedule = (events, now = new Date()) =>
  events
    .map((event) => {
      const next = nextReminder(event, now);
      if (!next) return null;
      const repeats = event.weekly && next - now <= 7 * 86400000;
      return {
        id: notificationId(event.id),
        ...reminderText(event),
        schedule: repeats
          ? // Capacitor : 1 = dimanche.
            { on: { weekday: next.getDay() + 1, hour: next.getHours(), minute: next.getMinutes() }, allowWhileIdle: true }
          : { at: next, allowWhileIdle: true },
        extra: { senote: 'planning' },
      };
    })
    .filter(Boolean)
    .slice(0, 400);
