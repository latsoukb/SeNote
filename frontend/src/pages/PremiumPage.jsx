import React, { useEffect, useRef, useState } from 'react';
import { track } from '../lib/telemetry';
import { Link, useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import Logo from '../components/Logo';
import ActionButton from '../components/ui/action-button';
import Icon from '../components/ui/icon';
import { useAuth } from '../context/AuthContext';
import { useEntitlement } from '../context/EntitlementContext';
import { isNativeApp } from '../lib/platform';
import { PLANS } from '../lib/freemium';
import PlanCards from '../components/PlanCards';
import PaymentStatus from '../components/PaymentStatus';
import PayMethodsLabel from '../components/PayMethodsLabel';
import { isPaymentEnabled, pendingPayment, startCheckout } from '../lib/payments';
import { userMessage } from '../lib/userMessage';

/**
 * Page de paiement SeNote Premium (édition publique). La connexion Google est exigée
 * par l'AuthGate : c'est elle qui dit quel compte débloquer. Au retour de GeniusPay
 * (`?paiement=…`), l'état affiché est celui que le serveur confirme.
 */
const PremiumPage = () => {
  const { user, signOut } = useAuth();
  const { premium, plan: currentPlan, premiumUntil, refresh } = useEntitlement();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('plan');
  const [selected, setSelected] = useState(PLANS.some((p) => p.id === wanted) ? wanted : 'yearly');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState(() => params.get('paiement') || pendingPayment(user?.id));
  const payRef = useRef(null);
  useEffect(() => {
    track('premium_viewed');
  }, []);
  // « Précédent » depuis la page de paiement peut restaurer cet écran tel quel.
  useEffect(() => {
    const restored = (e) => e.persisted && window.location.reload();
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);
  const chosenPlan = PLANS.find((p) => p.id === selected) || PLANS[1];
  const lifetime = currentPlan === 'lifetime';

  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      const ref = await startCheckout(selected, user?.id);
      // Sur le web la page est quittée : le bouton reste inactif jusque-là.
      if (!isNativeApp()) return;
      setReference(ref);
    } catch (e) {
      setError(userMessage(e));
    }
    setBusy(false);
  };

  // Fermer masque le suivi ; un paiement encore en attente reste revérifié en arrière-plan.
  const closeStatus = () => {
    setReference(null);
    setBusy(false);
    setParams({}, { replace: true });
  };

  const until = premiumUntil
    ? new Date(premiumUntil).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  return (
    <main className="h-dvh overflow-y-auto bg-ui-canvas px-4 py-10 text-ui-label">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-6 flex justify-center">
          <Logo size="md" />
        </div>
        <h1 className="type-title text-center">SeNote Premium</h1>
        <p className="mb-6 mt-1 text-center type-callout text-ui-label-2">
          Tout SeNote, sans limite et sans publicité.
        </p>

        <div className="material-panel mx-auto mb-8 max-w-md rounded-2xl p-4">
          <p className="type-footnote text-ui-label-2">Le Premium sera activé sur le compte :</p>
          <p className="break-all type-body font-semibold">{user?.email}</p>
          <button
            type="button"
            onClick={signOut}
            className="-mb-2 mt-1 inline-flex min-h-11 items-center type-footnote font-medium text-brand-600 dark:text-brand-400"
          >
            Ce n’est pas ton compte ? Changer de compte
          </button>
          {premium ? (
            <p className="mt-3 flex items-start gap-2 type-footnote text-ui-label-2">
              <Icon icon={Check} size="menu" className="mt-0.5" />
              {currentPlan === 'lifetime' ? 'Premium à vie : rien à payer.' : `Premium actif jusqu’au ${until}. Un nouveau paiement prolonge la durée.`}
            </p>
          ) : null}
        </div>

        {reference ? (
          <div className="mx-auto mb-8 max-w-md">
            <PaymentStatus
              reference={reference}
              abandoned={params.get('retour') === 'echec'}
              onConfirmed={refresh}
              onClose={closeStatus}
            />
          </div>
        ) : null}

        <PlanCards
          selected={selected}
          disabled={lifetime || busy}
          onChoose={(id) => {
            setSelected(id);
            setError('');
            requestAnimationFrame(() =>
              payRef.current?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                block: 'center',
              })
            );
          }}
        />

        {!lifetime ? (
          <section ref={payRef} aria-label="Paiement" className="mx-auto mt-10 max-w-md scroll-mt-6">
            <p className="mb-3 text-center type-callout text-ui-label-2">
              Offre choisie : <span className="font-semibold text-ui-label">{chosenPlan.name}</span> · {chosenPlan.price}{' '}
              {chosenPlan.period.startsWith('/') ? chosenPlan.period : ''}
            </p>
            <ActionButton
              variant="primary"
              className="w-full flex-col !gap-0 py-2"
              disabled={!isPaymentEnabled || busy}
              aria-busy={busy}
              onClick={pay}
            >
              {busy ? <span>Ouverture du paiement…</span> : <PayMethodsLabel />}
              {!isPaymentEnabled ? <span className="type-caption font-normal opacity-80">Bientôt disponible</span> : null}
            </ActionButton>
            {error ? (
              <p role="alert" className="mt-3 text-center type-callout text-ui-destructive">
                {error}
              </p>
            ) : null}
          </section>
        ) : null}

        <p className="mx-auto mt-6 max-w-md text-center type-footnote text-ui-label-2">
          Si ton abonnement s’arrête, tes cahiers restent visibles et exportables en PDF : rien n’est jamais supprimé.
        </p>
        <p className="mt-4 text-center">
          <Link to="/" className="inline-flex min-h-11 items-center type-footnote font-medium text-brand-600 dark:text-brand-400">
            Retour à SeNote
          </Link>
        </p>
      </div>
    </main>
  );
};

export default PremiumPage;
