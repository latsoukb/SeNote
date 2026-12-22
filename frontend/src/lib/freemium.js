/**
 * Règles du freemium (édition publique) — fonctions pures.
 * Gratuit : 3 cahiers éditables. Si l'abonnement mensuel/annuel n'est pas renouvelé,
 * les cahiers au-delà de 3 (les plus récents) restent visibles mais en lecture seule.
 * On ne supprime jamais de données ; l'export PDF reste toujours possible.
 */
export const FREE_NOTEBOOK_LIMIT = 3;

/**
 * Offres, dans l'ordre d'affichage (gauche, centre, droite). `perMonth` : la ligne « par mois » des cartes ;
 * `extra` : la précision sous le prix (1 500 × 12 = 18 000 FCFA : l'annuel économise 8 100, soit 45 %).
 */
export const PLANS = [
  { id: 'monthly', name: 'Mensuel', price: '1 500 FCFA', period: '/ mois', perMonth: '1 500 FCFA par mois', extra: 'Sans prélèvement automatique' },
  {
    id: 'yearly',
    name: 'Annuel',
    price: '9 900 FCFA',
    period: '/ an',
    note: 'Soit 825 FCFA par mois',
    perMonth: 'Soit 825 FCFA par mois',
    extra: 'Économie de 45 % sur l’année',
    popular: true,
  },
  {
    id: 'lifetime',
    name: 'À vie',
    price: '20 000 FCFA',
    period: 'une seule fois',
    note: 'Payé une fois, pour toujours',
    perMonth: 'Une seule fois, sans abonnement',
    extra: 'Aucun renouvellement',
  },
];

/** Couronne de chaque offre. */
export const TIERS = {
  monthly: { crown: 'bronze', label: 'Premium mensuel' },
  yearly: { crown: 'argent', label: 'Premium annuel' },
  lifetime: { crown: 'or', label: 'Premium à vie' },
};
/** Avantages, identiques sur les trois offres : seules la durée et la couronne changent. Uniquement du livré. */
export const PREMIUM_BENEFITS = [
  'Cahiers en nombre illimité',
  'Plus aucune publicité',
  'SeNia incluse, avec la voix',
];

/** Vrai si le profil donne droit au Premium à l'instant `now` (ms). */
export const isPremiumNow = (profile, now = Date.now()) => {
  if (!profile) return false;
  if (profile.plan === 'lifetime') return true;
  if (profile.plan === 'monthly' || profile.plan === 'yearly') {
    const until = profile.premium_until ? Date.parse(profile.premium_until) : NaN;
    return Number.isFinite(until) && until > now;
  }
  return false;
};

/** 'monthly' | 'yearly' | 'lifetime' pour un Premium actif, sinon null. */
export const tierOf = (profile, now = Date.now()) => (isPremiumNow(profile, now) ? profile.plan : null);

/**
 * Identifiants des cahiers verrouillés : tous ceux au-delà des 3 plus anciens
 * (date de création, puis identifiant pour un ordre stable). Vide si pas de limite.
 */
export const lockedNotebookIds = (notebooks, limited) => {
  if (!limited || notebooks.length <= FREE_NOTEBOOK_LIMIT) return new Set();
  const sorted = [...notebooks].sort(
    (a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id))
  );
  return new Set(sorted.slice(FREE_NOTEBOOK_LIMIT).map((n) => n.id));
};

/** Peut-on créer un cahier de plus ? */
export const canCreateNotebook = (notebookCount, limited) =>
  !limited || notebookCount < FREE_NOTEBOOK_LIMIT;
