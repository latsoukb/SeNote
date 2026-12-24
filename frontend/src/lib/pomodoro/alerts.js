/**
 * Prévenir à la fin d'une phase. Sur Android, les notifications sont confiées au système à
 * l'avance (elles sonnent même app fermée) ; dans le navigateur, seulement tant que SeNote est ouvert.
 */
import { isNativeApp } from '../platform';
import { notificationPermission } from '../planning/notifications';
import { CYCLES_BEFORE_LONG } from './engine';

/** La notification système part un peu après la fin : l'app, si elle est à l'écran, l'annule et prévient elle-même. */
export const NATIVE_DELAY_MS = 2000;
const TAG = 'pomodoro';

// Le greffon est rendu dans un objet : renvoyé seul d'une fonction async, Capacitor le fait passer pour
// une promesse (il répond à « then ») et l'attente ne finit jamais.
const plugin = async () => ({ n: (await import('@capacitor/local-notifications')).LocalNotifications });

export const endText = (phase, next) =>
  phase === 'focus'
    ? {
        title: 'Concentration terminée',
        body: next === 'long' ? 'Place à la pause longue.' : 'Place à la pause.',
      }
    : { title: 'Pause terminée', body: 'On reprend quand tu veux.' };

/** Les fins à annoncer : la phase en cours, et la pause qui s'enchaînera toute seule. */
export const plannedAlerts = (state) => {
  const s = state.session;
  if (s?.status !== 'running') return [];
  if (s.phase !== 'focus') return [{ at: s.endsAt, phase: s.phase, next: 'focus' }];
  const brk = s.cycle + 1 >= CYCLES_BEFORE_LONG ? 'long' : 'short';
  const list = [{ at: s.endsAt, phase: 'focus', next: brk }];
  if (state.settings.auto) list.push({ at: s.endsAt + s.config[brk] * 60000, phase: brk, next: 'focus' });
  return list;
};

export const channelFor = ({ sound, vibration }) => ({
  id: `pomodoro-${sound ? 's' : 'm'}${vibration ? 'v' : 'f'}`,
  name: `Pomodoro (${sound ? 'son' : 'sans son'}, ${vibration ? 'vibration' : 'sans vibration'})`,
  importance: sound || vibration ? 4 : 2,
  // Sans fichier, Android jouerait le son par défaut : on en donne un muet.
  sound: sound ? 'pomodoro.wav' : 'pomodoro_silence.wav',
  vibration,
});

/** Identifiant tiré de l'heure de fin : reprogrammer la même fin ne la double pas. */
export const alertId = (at) => 1500000000 + (Math.floor(at / 1000) % 400000000);

let webTimers = [];
let chain = Promise.resolve();

/** Remplace les alertes programmées par celles de l'état courant. */
export const syncAlerts = (state) => {
  chain = chain
    .then(async () => {
      webTimers.forEach(clearTimeout);
      webTimers = [];
      if (!isNativeApp()) return;
      const { n } = await plugin();
      const now = Date.now();
      const channel = channelFor(state.settings);
      const wanted = plannedAlerts(state).filter((a) => a.at > now);
      const { notifications } = await n.getPending();
      const stale = notifications.filter(
        (p) =>
          p.extra?.senote === TAG &&
          !wanted.some((a) => alertId(a.at) === p.id) &&
          // App cachée : une fin déjà passée dont l'alerte va sonner doit sonner.
          (document.visibilityState === 'visible' || p.extra.end > now)
      );
      if (stale.length) await n.cancel({ notifications: stale.map(({ id }) => ({ id })) });
      if (!wanted.length || (await notificationPermission()) !== 'granted') return;
      await n.createChannel?.(channel).catch(() => {});
      await n.schedule({
        notifications: wanted.map((a) => ({
          id: alertId(a.at),
          ...endText(a.phase, a.next),
          channelId: channel.id,
          schedule: { at: new Date(a.at + NATIVE_DELAY_MS), allowWhileIdle: true },
          extra: { senote: TAG, end: a.at },
        })),
      });
    })
    .catch(() => {});
  return chain;
};

let audio = null;
const chime = () => {
  if (!audio && typeof Audio !== 'undefined') audio = new Audio(`${process.env.PUBLIC_URL || ''}/sounds/pomodoro.wav`);
  return audio;
};

/** À appeler sur un geste : certains navigateurs ne jouent un son que s'il a d'abord été déclenché ainsi. */
export const primeSound = () => {
  const a = chime();
  if (!a) return;
  a.muted = true;
  Promise.resolve(a.play())
    .then(() => {
      a.pause();
      a.currentTime = 0;
      a.muted = false;
    })
    .catch(() => {
      a.muted = false;
    });
};

const playChime = () => {
  const a = chime();
  if (!a) return;
  a.muted = false;
  a.currentTime = 0;
  Promise.resolve(a.play()).catch(() => {});
};

/** Demande la permission une seule fois, sur un geste ; un refus est respecté sans relance. */
export const askPermissionOnce = async () => {
  const state = await notificationPermission();
  if (state !== 'prompt') return state;
  try {
    if (localStorage.getItem('senote-pomodoro-asked')) return state;
    localStorage.setItem('senote-pomodoro-asked', '1');
  } catch {
    /* sans mémoire, on demande : le système ne le proposera de toute façon qu'une fois */
  }
  return notificationPermission(true);
};

/** Une phase vient de finir pendant que le code tourne : son, vibration, notification du navigateur. */
export const ring = async (event, settings) => {
  const visible = document.visibilityState === 'visible';
  // Android : app cachée, ou notification système déjà partie, elle s'en charge (pas de double sonnerie).
  const system = !visible || Date.now() - event.at >= NATIVE_DELAY_MS;
  if (isNativeApp() && system && (await notificationPermission()) === 'granted') return;
  if (settings.sound) playChime();
  if (settings.vibration) navigator.vibrate?.([200, 100, 200]);
  if (!isNativeApp() && !visible && (await notificationPermission()) === 'granted') {
    const { title, body } = endText(event.phase, event.next);
    try {
      new Notification(title, { body, tag: TAG, silent: !settings.sound });
    } catch {
      /* Chrome Android sans service worker : rien à faire */
    }
  }
};
