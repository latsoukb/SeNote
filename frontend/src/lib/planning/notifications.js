/**
 * Rappels sur l'appareil : Android (planifiés par le système) ou navigateur (tant que SeNote est ouvert).
 * Notifications activées : c'est le serveur qui envoie (voir `serverReminders`), rien ici.
 */
import { toast } from 'sonner';
import { isNativeApp } from '../platform';
import { pushState } from '../push/push';
import { nativeSchedule, nextReminder, reminderText, notificationId } from './reminders';

// Le greffon est rendu dans un objet : renvoyé seul d'une fonction async, Capacitor le fait passer pour
// une promesse (il répond à « then ») et l'attente ne finit jamais.
const plugin = async () => ({ n: (await import('@capacitor/local-notifications')).LocalNotifications });

/** 'granted' | 'denied' | 'prompt' | 'unsupported'. `ask` : ouvre la demande du système. */
export const notificationPermission = async (ask = false) => {
  try {
    if (isNativeApp()) {
      const { n } = await plugin();
      let { display } = await n.checkPermissions();
      if (ask && display !== 'granted') ({ display } = await n.requestPermissions());
      return display.startsWith('prompt') ? 'prompt' : display;
    }
    if (typeof Notification === 'undefined') return 'unsupported';
    let state = Notification.permission;
    if (ask && state === 'default') state = await Notification.requestPermission();
    return state === 'default' ? 'prompt' : state;
  } catch {
    return 'unsupported';
  }
};

const cancelNative = async (n) => {
  const { notifications } = await n.getPending();
  const ours = notifications.filter((p) => p.extra?.senote === 'planning');
  if (ours.length) await n.cancel({ notifications: ours.map(({ id }) => ({ id })) });
};

let timers = [];
const clearTimers = () => {
  timers.forEach(clearTimeout);
  timers = [];
};

let chain = Promise.resolve();

/** Remplace tous les rappels planifiés par ceux de `events` (liste vide : tout annuler). */
export const syncReminders = (events) => {
  chain = chain
    .then(async () => {
      clearTimers();
      if (isNativeApp()) {
        const { n } = await plugin();
        await cancelNative(n);
        const list = nativeSchedule(events);
        if (list.length && (await notificationPermission()) === 'granted') await n.schedule({ notifications: list });
        return;
      }
      if (pushState() === 'on') return;
      const granted = (await notificationPermission()) === 'granted';
      const now = new Date();
      events.forEach((event) => {
        if (event.reminder == null) return;
        const ahead = { at: nextReminder(event, now), ...reminderText(event) };
        const onTime = {
          at: nextReminder({ ...event, reminder: 0 }, now),
          title: event.title,
          body: [`C’est l’heure · ${event.start}`, event.place].filter(Boolean).join(' · '),
        };
        (event.reminder ? [ahead, onTime] : [onTime]).forEach(({ at, title, body }) => {
          if (!at || at - now > 86400000) return;
          timers.push(
            setTimeout(() => {
              try {
                if (!granted) throw new Error('permission refusée');
                new Notification(title, { body, tag: String(notificationId(event.id)) });
              } catch {
                toast(title, { description: body, duration: 30000 }); // au moins dans l'app
              }
            }, at - now)
          );
        });
      });
    })
    .catch(() => {});
  return chain;
};
