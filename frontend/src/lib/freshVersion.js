import { loadSession } from './exam/store';
import { isPenSessionActive } from './pointerInput';

/**
 * Mise à jour de SeNote pendant qu'un onglet reste ouvert : les morceaux de code de l'ancienne version ne sont
 * plus sur le serveur. Au premier morceau introuvable, on réessaie, puis on recharge pour prendre la nouvelle
 * version. Les cahiers et l'examen en cours sont gardés sur l'appareil.
 */
const FLAG = 'senote-version-reload';
const MAIN = /static\/js\/main\.[\w-]+\.js/;

const readFlag = () => {
  try {
    return sessionStorage.getItem(FLAG);
  } catch {
    return null;
  }
};

/** Script principal servi par le site en ce moment, ou null (hors ligne). */
const servedMain = async () => {
  try {
    const page = await fetch(`${process.env.PUBLIC_URL || ''}/index.html`, { cache: 'no-store' });
    return page.ok ? (await page.text()).match(MAIN)?.[0] || null : null;
  } catch {
    return null;
  }
};
const runningMain = () => [...document.scripts].map((s) => s.src.match(MAIN)?.[0]).find(Boolean) || null;

/** Jamais de recharge au milieu d'un trait ou d'une épreuve : l'action échoue seule, avec son message. */
const working = () => isPenSessionActive() || Boolean(loadSession());

export const withFreshVersion = (load, { served = servedMain, running = runningMain, reload = () => window.location.reload(), busy = working, delay = 400 } = {}) =>
  async (id) => {
    try {
      return await load(id);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delay));
      try {
        return await load(id);
      } catch (e) {
        const latest = await served();
        // Une seule recharge par version : jamais de boucle.
        if (!latest || latest === running() || readFlag() === latest || busy()) throw e;
        try {
          sessionStorage.setItem(FLAG, latest);
        } catch {
          throw e;
        }
        reload();
        return new Promise(() => {}); // la page se recharge : aucune erreur à montrer
      }
    }
  };

/* global __webpack_chunk_load__ */
export const installFreshVersion = () => {
  if (typeof __webpack_chunk_load__ === 'undefined') return;
  // eslint-disable-next-line no-global-assign, no-native-reassign
  __webpack_chunk_load__ = withFreshVersion(__webpack_chunk_load__);
};
