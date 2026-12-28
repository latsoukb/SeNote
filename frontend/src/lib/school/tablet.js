/**
 * Premium à vie d'une tablette SeNote. Il appartient à la tablette, jamais au compte : la puce prouve au serveur
 * (`supabase/functions/tablet`) qu'elle est la bonne, à l'activation puis à chaque ouverture. Android garde la réponse ;
 * rien d'utile n'est écrit dans le navigateur, donc rien ne se copie vers un iPad, le site ou une autre tablette.
 */
import { supabase } from '../supabase';
import { isNativeApp } from '../platform';
import { applyKioskStatus } from '../kioskLock';
import { Kiosk } from '../../plugins/kiosk';

/** Libellé exact, le même partout. */
export const TABLET_PREMIUM = 'Premium à vie sur cette tablette SeNote seulement';

/** Un refus est redemandé, mais pas à chaque ouverture. */
const RETRY_MS = 6 * 3_600_000;
const REFUSED = 'senote-tablet-refused';

const refusedLately = (token) => {
  try {
    const r = JSON.parse(localStorage.getItem(REFUSED) || 'null');
    return r?.token === token.slice(0, 8) && Date.now() - r.at < RETRY_MS;
  } catch {
    return false;
  }
};
const rememberRefusal = (token) => {
  try {
    localStorage.setItem(REFUSED, JSON.stringify({ token: token.slice(0, 8), at: Date.now() }));
  } catch {
    /* redemandé plus tôt, sans dégât */
  }
};

const call = async (body) => {
  const { data, error } = await supabase.functions.invoke('tablet', { body });
  if (error || !data) throw error || new Error('tablet');
  return data;
};

const run = async () => {
  const { token, keyId } = await Kiosk.getTablet();
  if (!token && !keyId) return null;
  const asked = performance.now();
  let answer = null;
  if (keyId) {
    const { nonce } = await call({ action: 'challenge' });
    const { signature } = await Kiosk.signTablet({ nonce });
    answer = await call({ action: 'prove', nonce, keyId, signature });
    if (answer.state === 'replayed') return null; // deux ouvertures au même instant : l'autre a répondu
  }
  // Pas encore activée, ou remise à zéro : la puce crée une clé et se fait reconnaître avec le QR.
  if (!answer || answer.state === 'unknown') {
    if (!token || refusedLately(token)) return null;
    const { nonce } = await call({ action: 'challenge' });
    answer = await call({ action: 'register', nonce, token, ...(await Kiosk.attestTablet({ nonce })) });
    answer.first = answer.state === 'active';
    if (answer.state !== 'active') rememberRefusal(token);
  }
  applyKioskStatus(await Kiosk.setTablet({ answer: { ...answer, age: Math.round((performance.now() - asked) / 2) } }));
  return answer.first || answer.state !== 'active' ? answer.state : null;
};

let running = null;
/**
 * Renvoie ce qu'il faut dire à la personne, ou null : `active` (à l'instant), `revoked`, `used`, `not_genuine`,
 * `wrong_model`, `wrong_serial`, `invalid`. Sans réseau : null, la dernière réponse reste valable 60 jours.
 */
export const proveTablet = () => {
  if (!supabase || !isNativeApp() || navigator.onLine === false) return Promise.resolve(null);
  running ||= run().catch(() => null).finally(() => { running = null; });
  return running;
};
