import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { tierOf } from '../lib/freemium';
import { useSchoolLock } from '../lib/kioskLock';
import { isNativeApp } from '../lib/platform';
import { useAuth } from './AuthContext';
import PremiumDialog from '../components/PremiumDialog';
import { forgetPayment, isPaymentEnabled, pendingPayment, verifyPayment } from '../lib/payments';

const CACHE_KEY = 'senote-profile-v1';

/** Sans serveur configuré (développement) : aucune limite. */
const UNLIMITED = {
  limited: false,
  premium: false,
  tier: null,
  tabletPremium: false,
  profileKnown: false,
  plan: 'free',
  premiumUntil: null,
  openPremium: () => {},
  refresh: () => {},
};

const EntitlementContext = createContext(UNLIMITED);

const readCache = (userId) => {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return c?.userId === userId ? c.profile : null;
  } catch {
    return null;
  }
};

const writeCache = (userId, profile) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ userId, profile }));
  } catch {
    /* cache non mémorisé */
  }
};

const FREE_PROFILE = { plan: 'free', premium_until: null };

const AccountEntitlementProvider = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [profile, setProfile] = useState(() => (userId ? readCache(userId) : null));
  // Tant que rien n'est connu (ni cache ni réponse), on ne bloque pas : un abonné ne doit pas
  // se voir verrouiller une seconde au démarrage. Un échec réseau retombe sur « gratuit ».
  const [resolved, setResolved] = useState(Boolean(profile));
  const [now, setNow] = useState(Date.now);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    const cached = userId ? readCache(userId) : null;
    setProfile(cached);
    setResolved(Boolean(cached) || !userId);
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!supabase || !userId) return;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('plan, premium_until')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      const next = data || FREE_PROFILE;
      setProfile(next);
      writeCache(userId, next);
    } catch {
      /* hors ligne : on garde le dernier statut connu */
    } finally {
      setResolved(true);
    }
  }, [userId]);

  useEffect(() => {
    refresh();
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
      clearInterval(tick);
    };
  }, [refresh]);

  // Paiement resté en attente (app fermée avant la confirmation) : revérifié à l'ouverture et au retour.
  useEffect(() => {
    if (!isPaymentEnabled || !supabase || !userId) return undefined;
    const resume = async () => {
      const reference = document.visibilityState === 'visible' && pendingPayment(userId);
      if (!reference) return;
      try {
        const state = await verifyPayment(reference);
        if (state === 'confirmed' || state === 'failed' || state === 'refunded') forgetPayment();
        if (state === 'confirmed') refresh();
      } catch {
        /* hors ligne : nouvel essai au prochain retour */
      }
    };
    resume();
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [userId, refresh]);

  const tier = tierOf(profile, now);
  // Deux droits distincts : l'abonnement du compte vaut partout ; le Premium de la tablette ne quitte pas la tablette.
  const { premium: tabletPremium, known } = useSchoolLock();
  const premium = Boolean(tier) || tabletPremium;
  const told = !isNativeApp() || Boolean(known);
  const value = useMemo(
    () => ({
      // Sans compte : seulement les cahiers d'une tablette d'avant 2.28 (voir AuthGate), laissés modifiables.
      limited: Boolean(userId) && resolved && told && !premium,
      premium,
      tier,
      tabletPremium,
      // Le statut vient du cache ou du serveur, jamais d'un défaut : les pubs en dépendent.
      profileKnown: profile !== null && told,
      plan: profile?.plan || 'free',
      premiumUntil: profile?.premium_until || null,
      openPremium: (reason = 'limit') => setDialog(reason),
      // Relit le statut sur le serveur (après un paiement confirmé).
      refresh,
    }),
    [userId, resolved, premium, tier, tabletPremium, told, profile, refresh]
  );

  return (
    <EntitlementContext.Provider value={value}>
      {children}
      <PremiumDialog reason={dialog} onClose={() => setDialog(null)} onConfirmed={refresh} />
    </EntitlementContext.Provider>
  );
};

/** Droits du compte Google, lus sur le serveur dans les deux éditions : installer l'app ne donne aucun droit. */
export const EntitlementProvider = ({ children }) =>
  supabase ? <AccountEntitlementProvider>{children}</AccountEntitlementProvider> : <EntitlementContext.Provider value={UNLIMITED}>{children}</EntitlementContext.Provider>;

export const useEntitlement = () => useContext(EntitlementContext);
