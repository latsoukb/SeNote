import { supabase } from './supabase';

/**
 * Paiement Premium. Le fournisseur (agrégateur Wave / Orange Money) n'est pas encore branché :
 * tant que REACT_APP_PAYMENT_PROVIDER est vide, les boutons de paiement restent désactivés.
 */
export const PAYMENT_PROVIDER = process.env.REACT_APP_PAYMENT_PROVIDER || '';
export const isPaymentEnabled = Boolean(PAYMENT_PROVIDER);

/** Adresse de la page de paiement web (ex. https://exemple.com/premium) ; vide = pas encore ouverte. */
export const PAYMENT_PAGE_URL = process.env.REACT_APP_PAYMENT_PAGE_URL || '';

export const PAYMENT_METHODS = [
  { id: 'wave', label: 'Payer avec Wave' },
  { id: 'orange_money', label: 'Payer avec Orange Money' },
];

/**
 * Démarre un paiement : la fonction serveur `create-payment` (à écrire avec le fournisseur)
 * crée une ligne `pending` dans `payments` et renvoie l'adresse de paiement du fournisseur.
 * Contrat : POST { plan, method } -> { url }. Le compte débloqué est celui de la session.
 */
export const startPayment = async (plan, method) => {
  if (!isPaymentEnabled || !supabase) throw new Error('Paiement bientôt disponible');
  const { data, error } = await supabase.functions.invoke('create-payment', { body: { plan, method } });
  if (error || !data?.url) throw new Error(error?.message || 'Paiement indisponible');
  window.location.assign(data.url);
};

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
  const { isNativeApp } = await import('./platform');
  if (isNativeApp()) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: target });
  } else {
    window.open(target, '_blank', 'noopener');
  }
  return true;
};
