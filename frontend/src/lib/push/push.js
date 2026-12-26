/**
 * Notifications (messages, invitations, envois, rappels) par Web Push, édition publique sur le web seulement : jamais en école, jamais dans
 * l'application native. La permission n'est demandée que sur un geste de l'utilisateur (`enablePush`).
 */
import { isPublicEdition } from '../edition';
import { isNativeApp } from '../platform';
import { removePushSubscription, savePushSubscription } from '../friends/api';

/** Clé publique VAPID ; la clé privée est un secret de la fonction `push-message`. */
export const VAPID_PUBLIC_KEY =
  'BHS-pfRS-n7xGF_bjNotu3ZxrrzAXw8am715NnIgZQTn6SmFFWLXtRqtTupc5TVrf9SXbQNRJvrJhxC-XeCF1Tk';
/** Choix fait ici pour les MESSAGES ('on' | 'off'). Une permission donnée pour les rappels ne vaut pas accord. */
const PREF = 'senote-push';
/** Événement de fenêtre : les notifications viennent d'être activées ou coupées. */
export const PUSH_CHANGE = 'senote:push';

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* stockage indisponible : le choix vaut pour cette visite */
  }
};

const allowed = () => typeof window !== 'undefined' && isPublicEdition() && !isNativeApp();
const capable = () =>
  allowed() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** iPhone et iPad (l'iPad se présente comme un Mac tactile). */
const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = () =>
  navigator.standalone === true || Boolean(window.matchMedia?.('(display-mode: standalone)').matches);

/**
 * 'unsupported' : rien à proposer · 'install' : iPhone/iPad, à ajouter d'abord à l'écran d'accueil ·
 * 'denied' : bloquées dans le navigateur · 'on' · 'off'.
 */
export const pushState = () => {
  if (allowed() && isIOS() && !installed()) return 'install';
  if (!capable()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && read(PREF) === 'on' ? 'on' : 'off';
};
/** Vrai tant que l'utilisateur n'a jamais répondu pour les messages sur cet appareil. */
export const undecided = () => read(PREF) === null;

const scope = () => `${process.env.PUBLIC_URL || ''}/`;
const keyBytes = (base64url) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const subscribe = async () => {
  await navigator.serviceWorker.register(`${scope()}sw-push.js`, { scope: scope() });
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(VAPID_PUBLIC_KEY),
    }));
  const { endpoint, keys } = subscription.toJSON();
  await savePushSubscription(endpoint, keys.p256dh, keys.auth);
  return endpoint;
};

/** À appeler directement depuis un clic (iOS l'exige). Renvoie le nouvel état. */
const changed = () => window.dispatchEvent(new Event(PUSH_CHANGE));

export const enablePush = async () => {
  if (!capable()) return pushState();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return pushState();
  write(PREF, 'on');
  await subscribe();
  changed();
  return pushState();
};

/** À l'ouverture : redonne au serveur l'abonnement de cet appareil (il peut changer, ou changer de compte). */
export const syncPush = async () => {
  if (pushState() === 'on') await subscribe();
};

/** Adresse de l'abonnement de cet appareil, redonnée au serveur ; null si les notifications sont coupées. */
export const pushEndpoint = async () => (pushState() === 'on' ? subscribe() : null);

/** Cet appareil ne reçoit plus rien (déconnexion, ou coupé par l'utilisateur). */
export const releasePush = async () => {
  if (!capable()) return;
  const registration = await navigator.serviceWorker.getRegistration(scope());
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await Promise.allSettled([removePushSubscription(subscription.endpoint), subscription.unsubscribe()]);
};

export const disablePush = async () => {
  write(PREF, 'off');
  await releasePush();
  changed();
  return pushState();
};
