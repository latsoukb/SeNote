import { useEffect, useState } from 'react';
import { isPublicEdition } from '../edition';

/**
 * Accès à SeNia réservé aux adultes (décision de mise en ligne du 2026-12-14) :
 * tant que le numéro d'aide à l'enfance n'est pas confirmé, SeNia est caché aux
 * élèves de l'édition école. Le panneau IT qui permettait de l'activer n'existe plus (2.28) : une tablette où
 * un adulte l'avait activée la garde, les autres attendent une nouvelle décision.
 * Édition publique : SeNia est toujours accessible (public d'adultes).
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

/** Vrai si SeNia est activé sur cet appareil ; suit les changements en direct. */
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
