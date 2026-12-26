/** Rappels envoyés par le serveur (app fermée) : on lui confie ceux de CET appareil. */
import { planningSync } from '../friends/api';
import { pushEndpoint } from '../push/push';
import { nextReminder } from './reminders';

export const reminderItems = (events, now = new Date(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone) =>
  events
    .map((e) => {
      if (e.reminder == null) return null;
      const start = nextReminder({ ...e, reminder: 0 }, now);
      if (!start) return null;
      return { id: e.id, title: e.title, place: e.place || '', clock: e.start, start: start.toISOString(), lead: e.reminder, weekly: Boolean(e.weekly), tz };
    })
    .filter(Boolean)
    .slice(0, 200);

export const syncServerReminders = async (events) => {
  const endpoint = await pushEndpoint();
  if (endpoint) await planningSync(endpoint, reminderItems(events));
};
