import { isPublicEdition } from './edition';

/** Détecte si l'app tourne dans Capacitor (APK natif) */
export const isNativeApp = () => {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
};

export const isAndroid = () => {
  if (typeof window === 'undefined') return false;
  try {
    return window.Capacitor?.getPlatform?.() === 'android';
  } catch {
    return false;
  }
};

/** Tablette d'école (APK, ou `REACT_APP_KIOSK_MODE` pour l'essayer dans un navigateur). Jamais en édition publique. */
export const isKioskApp = () =>
  !isPublicEdition() && (isNativeApp() || process.env.REACT_APP_KIOSK_MODE === 'true');

/** Vue tablette (une page à la fois, page qui tourne) : APK, ou ?vue-tablette en développement pour la tester. */
export const isTabletView = () =>
  isNativeApp() ||
  (process.env.NODE_ENV !== 'production' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('vue-tablette'));
