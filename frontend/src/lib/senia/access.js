import { useEffect, useState } from 'react';
import { isPublicEdition } from '../edition';

/**
 * Accès à SenIA réservé aux adultes (décision de mise en ligne du 2026-12-14) :
 * tant que le numéro d'aide à l'enfance n'est pas confirmé, SenIA est caché aux
 * élèves. Seul un adulte peut l'activer, dans le panneau d'accès IT (7 taps sur
 * le logo + mot de passe IT), qui n'existe que sur la tablette.
 * Édition publique : SenIA est toujours accessible (public d'adultes), sans panneau IT.
 * En développement, `?senia` dans l'adresse l'active pour la session (tests, captures).
 */
const KEY = 'senote-senia-enabled';
const EVENT = 'senote:senia-access';

const devOverride = () =>
  process.env.NODE_ENV !== 'production' &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('senia');

export const isSeniaEnabled = () => {
  if (isPublicEdition() || devOverride()) return true;
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
};

export const setSeniaEnabled = (enabled) => {
  try {
    localStorage.setItem(KEY, enabled ? 'true' : 'false');
  } catch {
    /* réglage non mémorisé */
  }
  window.dispatchEvent(new Event(EVENT));
};

/** Vrai si SenIA est activé sur cet appareil ; suit les changements en direct. */
export const useSeniaEnabled = () => {
  const [enabled, setEnabled] = useState(isSeniaEnabled);
  useEffect(() => {
    const update = () => setEnabled(isSeniaEnabled());
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return enabled;
};
