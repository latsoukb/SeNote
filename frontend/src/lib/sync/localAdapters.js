import { scopedKey } from '../accountScope';
import {
  currentImageDbName,
  deleteImageDatabase,
  getPageImageBlob,
  listPageImageIds,
  putPageImageBlob,
} from '../pageImages';
import { getPdfSource, listPdfSourceIds, putPdfSource } from '../pageImages';

const SYNC_KEY = () => scopedKey('senote-sync-v1');

/** État de la synchronisation, propre au compte actif. */
export const syncStore = {
  load: () => {
    try {
      return JSON.parse(localStorage.getItem(SYNC_KEY()) || 'null');
    } catch {
      return null;
    }
  },
  save: (state) => {
    try {
      localStorage.setItem(SYNC_KEY(), JSON.stringify(state));
    } catch {
      /* stockage plein : l'état sera recalculé au prochain cycle (les envois sont idempotents) */
    }
  },
};

/** Images de l'appareil (IndexedDB) vues par le moteur : clés `i:<id>` et `s:<id>`. */
export const localImages = {
  listImageIds: listPageImageIds,
  listSourceIds: listPdfSourceIds,
  get: (key) => (key.startsWith('s:') ? getPdfSource(key.slice(2)) : getPageImageBlob(key.slice(2))),
  put: (key, blob) => (key.startsWith('s:') ? putPdfSource(key.slice(2), blob) : putPageImageBlob(key.slice(2), blob)),
};

/** Clés de stockage et base d'images du compte actif, à capturer AVANT de le déconnecter. */
export const captureAccountData = () => {
  const keys = ['senote-data-v3', 'senote-data-v3.bak', 'senote-sync-v1', 'senote-senia-v1', 'senote-senia-level', 'senote-senia-quota', 'senote-byok'].map(scopedKey);
  const imageDb = currentImageDbName();
  return async () => {
    keys.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignoré */
      }
    });
    await deleteImageDatabase(imageDb);
  };
};
