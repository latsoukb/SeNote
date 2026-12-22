import { supabase } from './supabase';
import { isNativeApp } from './platform';

/**
 * Paiement Premium par GeniusPay (Wave / Orange Money), édition publique uniquement.
 * Tant que REACT_APP_PAYMENT_PROVIDER ne vaut pas `geniuspay`, les boutons restent désactivés.
 * L'app n'envoie qu'un nom d'offre : le montant et l'activation sont décidés par le serveur.
 */
export const isPaymentEnabled = process.env.REACT_APP_PAYMENT_PROVIDER === 'geniuspay';

/** Page de paiement web ; renseignée, l'app Android l'ouvre au lieu de payer depuis l'app. */
export const PAYMENT_PAGE_URL = process.env.REACT_APP_PAYMENT_PAGE_URL || '';

const PENDING_KEY = 'senote-paiement-v1';
/** La page de paiement GeniusPay expire au bout de 24 h. */
const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const rememberPayment = (userId, reference) => {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ userId, reference, at: Date.now() }));
  } catch {
    /* non mémorisé : le webhook activera quand même le Premium */
  }
};

export const pendingPayment = (userId, now = Date.now()) => {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    return p && p.userId === userId && now - p.at < PENDING_MAX_AGE_MS ? p.reference : null;
  } catch {
    return null;
  }
};

export const forgetPayment = () => {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* rien à retirer */
  }
};

const ERRORS = {
  not_authenticated: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
  sandbox_only: 'Le paiement est en phase de test : ce compte n’y a pas encore accès.',
  already_lifetime: 'Tu as déjà le Premium à vie : rien à payer.',
  too_many: 'Trop de tentatives. Réessaie dans une heure.',
};
const DEFAULT_ERROR = 'Le paiement est indisponible pour le moment. Vérifie ta connexion et réessaie.';

const invoke = async (name, body) => {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data;
  const code = await error.context
    ?.json?.()
    .then((b) => b?.error)
    .catch(() => null);
  throw new Error(ERRORS[code] || DEFAULT_ERROR);
};

/**
 * Crée le paiement côté serveur puis ouvre la page GeniusPay : même onglet sur le web,
 * navigateur système sur Android (l'app reste ouverte derrière). Renvoie la référence.
 */
export const startCheckout = async (plan, userId) => {
  if (!isPaymentEnabled || !supabase) throw new Error('Le paiement arrive bientôt.');
  const native = isNativeApp();
  const data = await invoke('create-payment', { plan, native });
  if (!data?.url || !data?.reference) throw new Error(DEFAULT_ERROR);
  rememberPayment(userId, data.reference);
  if (native) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: data.url });
  } else {
    window.location.assign(data.url);
  }
  return data.reference;
};

/** État d'un paiement, confirmé par le serveur : confirmed | pending | failed | refunded | mismatch. */
export const verifyPayment = async (reference) => (await invoke('verify-payment', { reference }))?.state;

/** Ouvre la page de paiement : navigateur système sur mobile, nouvel onglet sur le web. */
export const openPaymentPage = async (planId) => {
  if (!PAYMENT_PAGE_URL) return false;
  let target = PAYMENT_PAGE_URL;
  try {
    const url = new URL(PAYMENT_PAGE_URL);
    if (planId) url.searchParams.set('plan', planId);
    target = url.toString();
  } catch {
    /* adresse relative ou invalide : utilisée telle quelle */
  }
  if (isNativeApp()) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: target });
  } else {
    window.open(target, '_blank', 'noopener');
  }
  return true;
};
