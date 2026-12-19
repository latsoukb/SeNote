import { scopedKey } from '../accountScope';

const KEY = () => scopedKey('senote-ads-v1');

/** Dernière activité de l'app sur cet appareil et pour ce compte. 0 = jamais ouverte (première utilisation). */
export const loadLastActive = () => {
  try {
    return Number(JSON.parse(localStorage.getItem(KEY()) || 'null')?.lastActiveAt) || 0;
  } catch {
    return 0;
  }
};

export const saveLastActive = (ms) => {
  try {
    localStorage.setItem(KEY(), JSON.stringify({ lastActiveAt: ms }));
  } catch {
    /* sans stockage : pas de pub (première utilisation à chaque fois) */
  }
};
