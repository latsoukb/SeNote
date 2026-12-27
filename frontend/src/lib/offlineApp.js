/**
 * Ouvrir SeNote sans Internet, sur le web : `sw-push.js` garde une copie de l'application. Jamais dans
 * l'application Android, qui a déjà tous ses fichiers.
 */
const DELAY_MS = 4000;

export const keepAppOffline = ({ delay = DELAY_MS } = {}) => {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  const scope = `${process.env.PUBLIC_URL || ''}/`;
  // Après l'ouverture : la copie ne ralentit pas l'arrivée des cahiers.
  setTimeout(async () => {
    try {
      await navigator.serviceWorker.register(`${scope}sw-push.js`, { scope });
      const { active } = await navigator.serviceWorker.ready;
      if (navigator.onLine) active?.postMessage({ type: 'senote-keep-app' });
    } catch {
      /* navigation privée ou stockage refusé : SeNote marche avec Internet */
    }
  }, delay);
};
