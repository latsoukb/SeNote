import React, { useEffect, useRef, useState } from 'react';
import { track } from '../lib/telemetry';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import Logo from '../components/Logo';
import ActionButton from '../components/ui/action-button';
import Icon from '../components/ui/icon';
import { cn } from '@/lib/utils';
import { useAuth } from '../context/AuthContext';
import { useEntitlement } from '../context/EntitlementContext';
import { PLANS } from '../lib/freemium';
import PlanCards from '../components/PlanCards';
import { PAYMENT_METHODS, isPaymentEnabled, startPayment } from '../lib/payments';

/**
 * Page de paiement web SeNote Premium (édition publique). La connexion Google est exigée
 * par l'AuthGate : c'est elle qui dit quel compte débloquer. Les boutons de paiement
 * restent désactivés tant que le fournisseur n'est pas branché.
 */
const PremiumPage = () => {
  const { user, signOut } = useAuth();
  const { premium, plan: currentPlan, premiumUntil } = useEntitlement();
  const [selected, setSelected] = useState('yearly');
  const [busy, setBusy] = useState(false);
  const payRef = useRef(null);
  useEffect(() => {
    track('premium_viewed');
  }, []);
  const chosenPlan = PLANS.find((p) => p.id === selected) || PLANS[1];

  const pay = async (method) => {
    setBusy(true);
    try {
      await startPayment(selected, method);
    } catch (e) {
      toast.error('Paiement impossible', { description: e.message });
      setBusy(false);
    }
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

        <PlanCards
          selected={selected}
          onChoose={(id) => {
            setSelected(id);
            requestAnimationFrame(() =>
              payRef.current?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                block: 'center',
              })
            );
          }}
        />

        <section ref={payRef} aria-label="Paiement" className="mx-auto mt-10 max-w-md scroll-mt-6">
          <p className="mb-3 text-center type-callout text-ui-label-2">
            Offre choisie : <span className="font-semibold text-ui-label">{chosenPlan.name}</span> · {chosenPlan.price}{' '}
            {chosenPlan.period.startsWith('/') ? chosenPlan.period : ''}
          </p>
        <div className="space-y-2">
          {PAYMENT_METHODS.map((m) => (
            <ActionButton
              key={m.id}
              variant="primary"
              className="w-full flex-col !gap-0 py-2"
              disabled={!isPaymentEnabled || busy}
              onClick={() => pay(m.id)}
            >
              <span>{m.label}</span>
              {!isPaymentEnabled ? <span className="type-caption font-normal opacity-80">Bientôt disponible</span> : null}
            </ActionButton>
          ))}
        </div>
        </section>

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
