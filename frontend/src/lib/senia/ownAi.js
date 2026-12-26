import { scopedKey } from '../accountScope';

/**
 * Interrupteur « Utiliser mon IA » : mémorisé sur l'appareil (par compte). Activé, la clé personnelle répond
 * directement ; désactivé, SeNia répond avec son quota gratuit et la clé ne sert qu'en secours.
 */
const KEY = () => scopedKey('senote-senia-own-ai');

export const loadUseOwnAi = () => {
  try {
    return localStorage.getItem(KEY()) === 'true';
  } catch {
    return false;
  }
};

export const saveUseOwnAi = (on) => {
  try {
    localStorage.setItem(KEY(), on ? 'true' : 'false');
  } catch {
    /* réglage non mémorisé */
  }
};
