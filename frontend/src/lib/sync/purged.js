/** Cahiers que l'utilisateur a supprimés définitivement : les seuls que la synchronisation peut effacer sans corbeille. */
import { scopedKey } from '../accountScope';

const KEY = 'senote-purged-v1';
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(scopedKey(KEY)) || '[]');
  } catch {
    return [];
  }
};

export const markPurged = (ids) => {
  try {
    localStorage.setItem(scopedKey(KEY), JSON.stringify([...new Set([...read(), ...ids])].slice(-2000)));
  } catch {
    /* stockage plein : au pire un cahier supprimé reviendra, rien ne se perd */
  }
};

export const wasPurged = (id) => read().includes(id);
