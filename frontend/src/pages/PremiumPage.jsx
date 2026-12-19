import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import Logo from '../components/Logo';
import ActionButton from '../components/ui/action-button';
import Icon from '../components/ui/icon';
import { cn } from '@/lib/utils';
import { useAuth } from '../context/AuthContext';
import { useEntitlement } from '../context/EntitlementContext';
import { PLANS, PREMIUM_BENEFITS } from '../lib/freemium';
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
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Logo size="md" />
        </div>
        <h1 className="type-title text-center">SeNote Premium</h1>
        <p className="mb-6 mt-1 text-center type-callout text-ui-label-2">
          Tout SeNote, sans limite et sans publicité.
        </p>

        <div className="material-panel mb-4 rounded-2xl p-4">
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

        <ul className="mb-5 space-y-1 px-1" aria-label="Avantages">
          {PREMIUM_BENEFITS.map((b) => (
            <li key={b} className="flex min-h-8 items-center gap-2.5 type-callout">
              <Icon icon={Check} size="menu" className="text-brand-600" />
              {b}
            </li>
          ))}
        </ul>

        <ul role="radiogroup" aria-label="Offre" className="mb-4 space-y-2">
          {PLANS.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                role="radio"
                aria-checked={selected === p.id}
                onClick={() => setSelected(p.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl bg-ui-surface px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  selected === p.id ? 'ring-2 ring-brand-500' : 'shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]'
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block type-body font-semibold">{p.name}</span>
                  <span className="block type-footnote text-ui-label-2">
                    {p.price} <span className="text-ui-label-3">{p.period}</span>
                  </span>
                  {p.note ? <span className="block type-caption text-ui-label-3">{p.note}</span> : null}
                </span>
                {selected === p.id ? <Icon icon={Check} size="bar" className="text-brand-600" /> : null}
              </button>
            </li>
          ))}
        </ul>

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

        <p className="mt-6 text-center type-footnote text-ui-label-2">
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
