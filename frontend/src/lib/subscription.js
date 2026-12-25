import { PLANS, isPremiumNow } from './freemium';

const dateLabel = (iso) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const planName = (id) => PLANS.find((p) => p.id === id)?.name || 'Premium';

/**
 * Résumé de l'abonnement affiché dans Réglages › Compte.
 * state : 'lifetime' | 'active' | 'expired' | 'free'.
 * canRenew : vrai si un achat (renouvellement ou reprise) a du sens.
 */
export const subscriptionSummary = (profile, now = Date.now()) => {
  const plan = profile?.plan || 'free';
  const premium = isPremiumNow(profile, now);

  if (premium && plan === 'lifetime') {
    return { state: 'lifetime', title: 'Premium à vie', detail: 'Aucun renouvellement à prévoir.', canRenew: false, plan };
  }
  if (premium) {
    const until = profile.premium_until ? dateLabel(profile.premium_until) : '';
    return {
      state: 'active',
      title: `Premium ${planName(plan).toLowerCase()}`,
      detail: until ? `Échéance : ${until}` : 'Échéance inconnue',
      canRenew: true,
      plan,
    };
  }
  if (plan === 'monthly' || plan === 'yearly') {
    const until = profile.premium_until ? dateLabel(profile.premium_until) : '';
    return {
      state: 'expired',
      title: 'Abonnement expiré',
      detail: until ? `Expiré le ${until}. Tes cahiers sont toujours là.` : 'Tes cahiers sont toujours là.',
      canRenew: true,
      plan,
    };
  }
  return { state: 'free', title: 'Version gratuite', detail: null, canRenew: false, plan: 'free' };
};
