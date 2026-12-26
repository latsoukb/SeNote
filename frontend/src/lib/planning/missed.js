/** Rappels passés sans notification : la pastille de l'emploi du temps au retour. */
import { useEffect, useState } from 'react';
import { scopedKey } from '../accountScope';
import { pushState } from '../push/push';
import { nextReminder } from './reminders';

const KEY = () => scopedKey('senote-planning-seen');
const EVENT = 'senote:planning-seen';

const readSeen = () => {
  try {
    return Number(localStorage.getItem(KEY())) || 0;
  } catch {
    return 0;
  }
};
export const markPlanningSeen = (now = Date.now()) => {
  try {
    localStorage.setItem(KEY(), String(now));
  } catch {
    /* stockage plein : la pastille reviendra */
  }
  window.dispatchEvent(new Event(EVENT));
};

/** Événements dont un rappel (« avant » ou « à l'heure ») est tombé entre `since` et `now`. */
export const missedReminders = (events, since, now = new Date()) =>
  events.filter((event) => {
    if (event.reminder == null) return false;
    return [event, { ...event, reminder: 0 }].some((e) => {
      const next = nextReminder(e, since);
      return next && next <= now;
    });
  });

/** Ceux que l'appareil n'a pas pu annoncer (aucune notification activée). */
export const currentMissed = (events) => {
  if (!['off', 'denied', 'unsupported', 'install'].includes(pushState())) return [];
  let since = readSeen();
  if (!since) {
    markPlanningSeen();
    since = Date.now();
  }
  return missedReminders(events, new Date(since));
};

export const useMissedReminders = (events) => {
  const [missed, setMissed] = useState([]);
  useEffect(() => {
    const update = () => setMissed(currentMissed(events));
    update();
    const timer = setInterval(update, 30000);
    window.addEventListener(EVENT, update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener(EVENT, update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [events]);
  return missed;
};
