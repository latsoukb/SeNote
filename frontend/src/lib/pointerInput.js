/** Détection stylet / doigt / paume — comportement type GoodNotes */

import { isNativeApp } from './platform';

const PALM_SIZE_PX = 28;
const FINGER_MAX_PX = 24;

/** Sessions stylet actives (évite scroll/pan pendant l'écriture) */
let penSessionCount = 0;

export const beginPenSession = () => {
  penSessionCount += 1;
};

let penLiftedAt = 0;

export const endPenSession = () => {
  penSessionCount = Math.max(0, penSessionCount - 1);
  penLiftedAt = Date.now();
};

export const isPenSessionActive = () => penSessionCount > 0;

/**
 * Stylet posé, ou levé à l'instant (entre deux lettres) : la main repose sur l'écran.
 * Aucun geste du doigt (déplacer, zoomer, tourner la page) ne doit alors démarrer.
 */
export const PEN_REST_MS = 800;
export const isPenBusy = () => penSessionCount > 0 || Date.now() - penLiftedAt < PEN_REST_MS;

/** Android WebView / Chrome : le doigt est touch, le stylet est pen — pas d'heuristique pression */
const isStrictPenOnlyPlatform = () => {
  if (isNativeApp()) return true;
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
};

export const isPalmTouch = (e) => {
  if (!e || e.pointerType !== 'touch') return false;
  if (isPenSessionActive()) return true;
  const w = e.width || 0;
  const h = e.height || 0;
  if (w === 0 && h === 0) {
    // iOS : contact large sans dimensions → traiter comme paume si session stylet
    return false;
  }
  return w > PALM_SIZE_PX || h > PALM_SIZE_PX;
};

export const isStylusPointer = (e) => {
  if (!e) return false;
  if (e.pointerType === 'pen') return true;
  if (e.pointerType === 'mouse') return true;
  if (e.pointerType === 'touch') {
    if (isPenSessionActive()) return false;
    const w = e.width || 0;
    const h = e.height || 0;
    const pressure = e.pressure > 0 ? e.pressure : 0;
    if (pressure >= 0.25) return true;
    if (w > 0 || h > 0) {
      return w < FINGER_MAX_PX && h < FINGER_MAX_PX && pressure > 0.08;
    }
    return pressure > 0.12;
  }
  return false;
};

export const isFingerPointer = (e) => {
  if (!e || e.pointerType !== 'touch') return false;
  if (isPenSessionActive()) return false;
  if (isPalmTouch(e)) return false;
  return !isStylusPointer(e);
};

/** true = le doigt ne doit pas dessiner (scroll / pan uniquement) */
export const shouldIgnoreDrawPointer = (e, stylusOnly) => {
  if (!stylusOnly) return false;
  if (isPalmTouch(e)) return true;
  if (isPenSessionActive() && e.pointerType === 'touch') return true;
  if (isStrictPenOnlyPlatform()) {
    return e.pointerType !== 'pen';
  }
  return isFingerPointer(e);
};

export const canDrawWithPointer = (e, stylusOnly) => {
  if (isPalmTouch(e)) return false;
  if (isPenSessionActive() && e.pointerType === 'touch') return false;
  if (!stylusOnly) return true;
  if (isStrictPenOnlyPlatform()) {
    return e.pointerType === 'pen';
  }
  return isStylusPointer(e);
};
