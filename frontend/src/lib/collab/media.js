import { collectMedia } from '../senoteFile';
import { localImages } from '../sync/localAdapters';
import * as api from './api';

/** Clés d'images (`i:`) et de PDF d'origine (`s:`) utilisés par un cahier. */
export const mediaKeys = (nb) => {
  const { images, sources } = collectMedia(nb);
  return [...images.map((id) => `i:${id}`), ...sources.map((id) => `s:${id}`)];
};

const fileName = (key) => key.replace(':', '-');

/** Envoie les médias du cahier absents du serveur (un éditeur seulement : le serveur le vérifie). */
export const uploadMissingMedia = async (nb) => {
  const keys = mediaKeys(nb);
  if (!keys.length) return 0;
  const remote = await api.listFiles(nb.id);
  let sent = 0;
  for (const key of keys) {
    if (remote.has(fileName(key))) continue;
    const blob = await localImages.get(key);
    if (!blob) continue;
    await api.uploadFile(nb.id, key, blob);
    sent += 1;
  }
  return sent;
};

/** Télécharge les médias du cahier absents de cet appareil. Renvoie le nombre de médias manquants restants. */
export const downloadMissingMedia = async (nb) => {
  let missing = 0;
  for (const key of mediaKeys(nb)) {
    try {
      if (await localImages.get(key)) continue;
      await localImages.put(key, await api.downloadFile(nb.id, key));
    } catch {
      missing += 1;
    }
  }
  return missing;
};
