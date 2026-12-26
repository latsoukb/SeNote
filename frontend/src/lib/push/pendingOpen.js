/**
 * Destination d'une notification touchée. Le service worker la garde en plus du message qu'il envoie à la
 * fenêtre : une app en veille, rechargée ou rouverte sur sa dernière page perdait le message et restait là
 * où elle était.
 */
const MAX_AGE_MS = 5 * 60_000;
const key = () => new URL('__pending-open', `${window.location.origin}${process.env.PUBLIC_URL || ''}/`).href;

/** La destination en attente, retirée après lecture : { path, at } ou null. */
export const takePendingOpen = async () => {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open('senote-nav');
  const response = await cache.match(key());
  if (!response) return null;
  await cache.delete(key());
  const pending = await response.json();
  return pending?.path && Date.now() - pending.at < MAX_AGE_MS ? pending : null;
};
