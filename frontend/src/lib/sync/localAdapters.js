import { scopedKey } from '../accountScope';
import { createStore as createWorkspaceStore } from '../idbStore';
import {
  currentImageDbName,
  deleteImageDatabase,
  getPageImageBlob,
  listPageImageIds,
  putPageImageBlob,
} from '../pageImages';
import { getPdfSource, listPdfSourceIds, putPdfSource } from '../pageImages';

/**
 * État de synchronisation propre au compte actif. La clé est fixée à la création : un cycle qui se
 * termine après un changement de compte n'écrit pas chez le suivant.
 */
const createStore = (base) => {
  const key = scopedKey(base);
  return {
    load: () => {
      try {
        return JSON.parse(localStorage.getItem(key) || 'null');
      } catch {
        return null;
      }
    },
    save: (state) => {
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* stockage plein : l'état sera recalculé au prochain cycle (les envois sont idempotents) */
      }
    },
  };
};

/** Google Drive. */
export const createDriveStore = () => createStore('senote-drive-sync-v1');
/** Ancien serveur (lu pour la migration ; même clé que l'ancienne synchronisation). */
export const createLegacyStore = () => createStore('senote-sync-v1');

/** Images de l'appareil (IndexedDB) vues par le moteur : clés `i:<id>` et `s:<id>`. */
export const localImages = {
  listImageIds: listPageImageIds,
  listSourceIds: listPdfSourceIds,
  get: (key) => (key.startsWith('s:') ? getPdfSource(key.slice(2)) : getPageImageBlob(key.slice(2))),
  put: (key, blob) => (key.startsWith('s:') ? putPdfSource(key.slice(2), blob) : putPageImageBlob(key.slice(2), blob)),
};

/** Clés de stockage et base d'images du compte actif, à capturer AVANT de le déconnecter. */
export const captureAccountData = () => {
  const keys = ['senote-data-v3', 'senote-data-v3.bak', 'senote-sync-v1', 'senote-drive-sync-v1', 'senote-drive-v1', 'senote-purged-v1', 'senote-senia-v1', 'senote-senia-level', 'senote-senia-quota', 'senote-byok'].map(scopedKey);
  const imageDb = currentImageDbName();
  const overflow = createWorkspaceStore('senote-workspace');
  const apart = ['senote-data-v3', 'senote-data-v3.bak'].map(scopedKey);
  return async () => {
    await Promise.all(apart.map((k) => overflow.remove(k)));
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
