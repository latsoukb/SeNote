import React from 'react';
import { Check, X } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import Icon from './ui/icon';
import IconButton from './ui/icon-button';
import ActionButton from './ui/action-button';
import { FREE_NOTEBOOK_LIMIT, PLANS, PREMIUM_BENEFITS } from '../lib/freemium';
import { PAYMENT_PAGE_URL, openPaymentPage } from '../lib/payments';

const MESSAGES = {
  limit: `La version gratuite de SeNote permet ${FREE_NOTEBOOK_LIMIT} cahiers. Passe à Premium pour en créer autant que tu veux.`,
  locked: `Ce cahier est en lecture seule : la version gratuite permet de modifier ${FREE_NOTEBOOK_LIMIT} cahiers. Tes données sont intactes et tu peux toujours les exporter en PDF.`,
  voice: 'Parle à SeNia au lieu d’écrire : la voix est transcrite pour toi. Réservée aux comptes Premium.',
  audio: 'SeNia peut écouter tes enregistrements et les transcrire. Réservé aux comptes Premium.',
  account: 'Tout SeNote, sans limite et sans publicité.',
};

/** Écran d'abonnement SeNote Premium. Le paiement (Wave) viendra plus tard. */
const PremiumDialog = ({ reason, onClose }) => (
  <Dialog open={Boolean(reason)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-md" hideClose>
      <DialogClose asChild>
        <IconButton icon={X} label="Fermer" className="absolute right-2 top-2" />
      </DialogClose>
      <DialogHeader className="pr-10">
        <DialogTitle>SeNote Premium</DialogTitle>
        <DialogDescription>{MESSAGES[reason] || MESSAGES.account}</DialogDescription>
      </DialogHeader>
      <ul className="space-y-1" aria-label="Avantages">
        {PREMIUM_BENEFITS.map((b) => (
          <li key={b} className="flex min-h-8 items-center gap-2.5 type-callout text-ui-label">
            <Icon icon={Check} size="menu" className="text-brand-600" />
            {b}
          </li>
        ))}
      </ul>
      <ul className="space-y-2">
        {PLANS.map((plan) => (
          <li key={plan.id} className="rounded-2xl bg-ui-fill/10 px-4 py-3">
            <p className="type-body font-semibold text-ui-label">{plan.name}</p>
            <p className="type-footnote text-ui-label-2">
              {plan.price} <span className="text-ui-label-3">{plan.period}</span>
            </p>
            {plan.note ? <p className="type-caption text-ui-label-3">{plan.note}</p> : null}
          </li>
        ))}
      </ul>
      <ActionButton variant="primary" disabled={!PAYMENT_PAGE_URL} onClick={openPaymentPage}>
        {PAYMENT_PAGE_URL ? 'Choisir une offre sur le web' : 'Bientôt disponible'}
      </ActionButton>
      <p className="flex items-start gap-2 type-footnote text-ui-label-2">
        <Icon icon={Check} size="menu" className="mt-0.5" />
        Si ton abonnement s’arrête, tes cahiers restent visibles et exportables en PDF : rien n’est jamais supprimé.
      </p>
      <ActionButton variant="plain" onClick={onClose}>
        Plus tard
      </ActionButton>
    </DialogContent>
  </Dialog>
);

export default PremiumDialog;
