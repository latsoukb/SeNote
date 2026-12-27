import { useSyncExternalStore } from 'react';

/**
 * Repères posés par-dessus une page, sans la modifier : une ligne trouvée par la recherche, ou les traits
 * écrits au moment écouté. Un seul état pour l'écran d'écriture ; seule la page concernée se redessine.
 */
let state = { found: null, audio: null };
const listeners = new Set();

export const setPageMarks = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** { pageId, box } ou null. */
export const useFoundMark = (pageId) => useSyncExternalStore(subscribe, () => (state.found?.pageId === pageId ? state.found : null));

/** { recordings, current: { pageId, ids }, onTap } ou null. */
export const useAudioMark = () => useSyncExternalStore(subscribe, () => state.audio);
