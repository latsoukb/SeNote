import React from 'react';
import { Check } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import ActionButton from './ui/action-button';
import { FREE_NOTEBOOK_LIMIT, PLANS } from '../lib/freemium';

const MESSAGES = {
  limit: `La version gratuite de SeNote permet ${FREE_NOTEBOOK_LIMIT} cahiers. Passe à Premium pour en créer autant que tu veux.`,
  locked: `Ce cahier est en lecture seule : la version gratuite permet de modifier ${FREE_NOTEBOOK_LIMIT} cahiers. Tes données sont intactes et tu peux toujours les exporter en PDF.`,
  account: 'Cahiers en nombre illimité, pour toutes tes matières.',
};

/** Écran d'abonnement SeNote Premium. Le paiement (Wave) viendra plus tard. */
const PremiumDialog = ({ reason, onClose }) => (
  <Dialog open={Boolean(reason)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>SeNote Premium</DialogTitle>
        <DialogDescription>{MESSAGES[reason] || MESSAGES.account}</DialogDescription>
      </DialogHeader>
      <ul className="space-y-2">
        {PLANS.map((plan) => (
          <li
            key={plan.id}
            className="flex items-center gap-3 rounded-2xl bg-ui-fill/10 px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="type-body font-semibold text-ui-label">{plan.name}</p>
              <p className="type-footnote text-ui-label-2">
                {plan.price} <span className="text-ui-label-3">{plan.period}</span>
              </p>
              {plan.note ? <p className="type-caption text-ui-label-3">{plan.note}</p> : null}
            </div>
            <ActionButton variant="secondary" disabled aria-label={`${plan.name} : bientôt disponible`}>
              Bientôt disponible
            </ActionButton>
          </li>
        ))}
      </ul>
      <p className="flex items-start gap-2 type-footnote text-ui-label-2">
        <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        Si ton abonnement s’arrête, tes cahiers restent visibles et exportables en PDF : rien n’est jamais supprimé.
      </p>
      <ActionButton variant="plain" onClick={onClose}>
        Plus tard
      </ActionButton>
    </DialogContent>
  </Dialog>
);

export default PremiumDialog;
