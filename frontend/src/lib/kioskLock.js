/** Tablette d'école : état du blocage décidé par Android (`KioskManager.java`). Partout ailleurs, jamais bloqué. */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isNativeApp } from './platform';
import { Kiosk } from '../plugins/kiosk';

export const FREE = { deviceOwner: false, locked: false, hasSchedule: false, clockDoubt: false, until: 0, freed: false, freeUntil: 0, premium: false, premiumUntil: 0 };

let last = FREE;
const EVENT = 'senote:lock';
/** `known` : Android a répondu. Avant, on ne dit pas « gratuit » à une tablette Premium. */
const keep = (status) => {
  last = { ...FREE, ...status, known: true };
  window.dispatchEvent(new Event(EVENT));
  return last;
};

export const applyKioskStatus = keep;

export async function getKioskStatus() {
  if (!isNativeApp()) return FREE;
  try {
    return keep(await Kiosk.getStatus());
  } catch {
    last = { ...last, known: true };
    window.dispatchEvent(new Event(EVENT));
    return FREE;
  }
}

/** Bouton Retour d'Android : il revient en arrière dans SeNote. Et suivi du blocage. */
export async function initKioskLock() {
  if (!isNativeApp()) return;
  const { App } = await import('@capacitor/app');
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
  });
  App.addListener('appStateChange', ({ isActive }) => isActive && getKioskStatus());
  Kiosk.addListener('lockChanged', keep);
  getKioskStatus();
}

export const useSchoolLock = () => {
  const [status, setStatus] = useState(last);
  useEffect(() => {
    const update = () => setStatus(last);
    update();
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return status;
};

/** L'heure est celle de l'école (la tablette y est réglée). */
export const lockEnd = (until) =>
  until ? new Date(until).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';

/**
 * Vrai, avec une explication, si l'action a besoin de sortir de SeNote pendant les cours : la connexion Google
 * s'ouvre dans le navigateur, bloqué à ce moment. Se déconnecter laisserait l'élève dehors jusqu'au soir.
 */
export const refuseDuringSchool = async (what) => {
  const { locked, until } = await getKioskStatus();
  if (!locked) return false;
  toast(what, {
    description: until ? `Possible après les cours, à partir de ${lockEnd(until)}.` : 'Possible après les cours.',
    duration: 8000,
  });
  return true;
};

export async function openSystemSettings(type) {
  await Kiosk.openSystemSettings({ type });
}

export async function installApk(uri) {
  await Kiosk.installApk({ uri });
}
