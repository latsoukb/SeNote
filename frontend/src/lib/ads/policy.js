/**
 * Règles des publicités (édition publique, comptes gratuits). Fonctions pures, testées :
 * c'est le SEUL endroit qui décide si une pub peut apparaître.
 *
 * Une « ouverture » est un lancement de l'app ou un retour au premier plan. La décision porte sur
 * cette ouverture, avec une fenêtre courte : si les conditions ne sont pas réunies à temps
 * (profil inconnu, boîte de dialogue ouverte…), il n'y a pas de pub cette fois.
 */

/** Pas de pub si l'app a été utilisée il y a moins de 30 minutes. */
export const MIN_GAP_MS = 30 * 60 * 1000;
/** La Bibliothèque doit être affichée depuis un instant avant d'envisager une pub. */
export const SETTLE_MS = 1500;
/** Passé ce délai après l'ouverture, on renonce : une pub tardive serait intrusive. */
export const WINDOW_MS = 10_000;

/** Écran affiché, d'après l'adresse : 'library' | 'senia' | 'editor' | 'other'. */
export const routeKind = (pathname, search = '') => {
  if (pathname.startsWith('/notebook/')) return 'editor';
  if (pathname !== '/') return 'other';
  const view = new URLSearchParams(search).get('view');
  if (view === 'senia') return 'senia';
  return view === 'friends' ? 'other' : 'library'; // messagerie : jamais de pub
};

/**
 * @returns {{ action: 'show' | 'wait' | 'skip', reason: string }}
 * `profileKnown` : le statut Premium vient du cache ou du serveur (jamais d'un défaut) ;
 * `firstLaunch` : aucune ouverture mémorisée (première utilisation sur cet appareil).
 */
export const decideOpenAd = ({
  publicEdition,
  native,
  signedIn,
  profileKnown,
  premium,
  firstLaunch,
  prevActiveAt,
  openAt,
  now,
  shown,
  route,
  dialogOpen,
}) => {
  if (!publicEdition || !native || !signedIn) return { action: 'skip', reason: 'not_eligible' };
  if (shown) return { action: 'skip', reason: 'already_shown' };
  if (firstLaunch) return { action: 'skip', reason: 'first_launch' };
  if (now - prevActiveAt < MIN_GAP_MS) return { action: 'skip', reason: 'recent' };
  if (now - openAt > WINDOW_MS) return { action: 'skip', reason: 'timeout' };
  if (route === 'editor' || route === 'senia' || route === 'other') return { action: 'skip', reason: 'busy' };
  if (!profileKnown) return { action: 'wait', reason: 'profile_unknown' };
  if (premium) return { action: 'skip', reason: 'premium' };
  if (now - openAt < SETTLE_MS) return { action: 'wait', reason: 'settling' };
  if (dialogOpen) return { action: 'wait', reason: 'dialog' };
  return { action: 'show', reason: 'ok' };
};
