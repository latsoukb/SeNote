/**
 * Vidéos de séance (PostHog Session Replay), édition publique seulement : règles, sans rien charger.
 *
 * - Rien n'est filmé sans un « Accepter » du compte actif. Sans réponse, ou après un refus : rien.
 * - Une séance sur dix, tirée d'après l'identifiant de séance : même réponse pendant toute la séance.
 * - Les règles de masquage sont ici, pas sur le tableau de bord PostHog : personne ne peut les relâcher à distance.
 */
import { scopedKey } from './accountScope';

export const REPLAY_SAMPLE_RATE = 0.1;

/* ── Accord ── */
const CONSENT_KEY = 'senote-replay-consent-v1';
const CHANGED = 'senote-replay-consent';

/** 'yes', 'no', ou null tant que la question n'a pas de réponse. */
export const readReplayConsent = () => {
  try {
    const v = localStorage.getItem(scopedKey(CONSENT_KEY));
    return v === 'yes' || v === 'no' ? v : null;
  } catch {
    return 'no'; // réponse impossible à mémoriser : on ne filme pas et on ne redemande pas
  }
};

export const writeReplayConsent = (accepted) => {
  try {
    localStorage.setItem(scopedKey(CONSENT_KEY), accepted ? 'yes' : 'no');
  } catch {
    /* non mémorisé : readReplayConsent reste à « non » */
  }
  window.dispatchEvent(new Event(CHANGED));
};

/** Changement ici ou dans un autre onglet. */
export const subscribeReplayConsent = (fn) => {
  window.addEventListener(CHANGED, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener('storage', fn);
  };
};

/* ── Une séance sur dix ── */
export const isSessionSampled = (sessionId, rate = REPLAY_SAMPLE_RATE) => {
  if (!sessionId) return false;
  let hash = 0;
  for (let i = 0; i < sessionId.length; i += 1) hash = (Math.imul(hash, 31) + sessionId.charCodeAt(i)) | 0;
  return Math.abs(hash) % 1000 < rate * 1000;
};

/* ── Masquage ── */
/** Surfaces absentes de la vidéo (un cadre vide à la place) : pages, encre, calculatrice, images, dessins. */
const BLOCKED = [
  '[data-page-viewport]',
  '[data-reach-bounds]',
  '[data-instrument]',
  '[data-instrument-ui]',
  '.cc-body',
  'canvas',
  'img',
  'picture',
  'video',
  'audio',
  'iframe',
  'object',
  'embed',
  'svg:not(.lucide)', // les icônes de l'interface restent, l'encre et les figures non
].join(',');

/** Attributs de mise en forme : les seuls gardés tels quels. Titres, libellés, liens, valeurs… sont masqués. */
const SAFE_ATTRIBUTES = new Set(
  ('class style type role dir lang hidden disabled width height viewbox fill stroke stroke-width stroke-linecap ' +
    'stroke-linejoin d points x y x1 x2 y1 y2 cx cy r rx ry transform rel media _csstext').split(' ')
);
const URL_IN_CSS = /url\((?:"[^"]*"|'[^']*'|[^)]*)\)/gi;

export const maskAttribute = (name, value) => {
  const key = String(name).toLowerCase();
  if (key.startsWith('rr_')) return value; // dimensions et défilement calculés par l'enregistreur
  if (!SAFE_ATTRIBUTES.has(key)) return typeof value === 'string' ? '' : value;
  return key === 'style' && typeof value === 'string' ? value.replace(URL_IN_CSS, 'none') : value;
};

/** « /notebook/abc/page/2 » → « /notebook » : l'écran, jamais l'identifiant du cahier. */
export const maskUrl = (url) => {
  try {
    const u = new URL(url);
    const screen = (u.pathname === '/' && u.hash.startsWith('#/') ? u.hash.slice(1) : u.pathname).split(/[/?]/)[1] || '';
    return `${u.origin}/${/^[a-z-]{1,20}$/.test(screen) ? screen : ''}`;
  } catch {
    return '';
  }
};

const maskText = (text) => String(text ?? '').replace(/\S/g, '*');

export const REPLAY_OPTIONS = {
  blockSelector: BLOCKED,
  maskTextSelector: '*',
  maskTextFn: maskText,
  maskAllInputs: true,
  maskInputFn: maskText,
  maskAllElementAttributes: false, // remplacé par la liste ci-dessus, plus lisible et aussi stricte
  maskAttributeFn: maskAttribute,
  maskCapturedNetworkRequestFn: (request) => ({ ...request, name: maskUrl(request.name) }),
  recordHeaders: false,
  recordBody: false,
  recordCrossOriginIframes: false,
  collectFonts: false,
  captureCanvas: { recordCanvas: false },
  // Le trajet du doigt, de la souris ou du stylet redessinerait l'écriture : on ne garde que les appuis sur l'interface.
  sampling: {
    mousemove: false,
    mouseInteraction: {
      MouseUp: false,
      MouseDown: false,
      Click: true,
      ContextMenu: false,
      DblClick: false,
      Focus: false,
      Blur: false,
      TouchStart: false,
      TouchMove_Departed: false,
      TouchEnd: false,
      TouchCancel: false,
    },
  },
};
