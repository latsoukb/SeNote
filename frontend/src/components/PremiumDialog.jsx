import React, { useEffect } from 'react';
import { track } from '../lib/telemetry';
import { Check, X } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import Icon from './ui/icon';
import IconButton from './ui/icon-button';
import ActionButton from './ui/action-button';
import { FREE_NOTEBOOK_LIMIT } from '../lib/freemium';
import PlanCards from './PlanCards';
import { PAYMENT_PAGE_URL, openPaymentPage } from '../lib/payments';

const MESSAGES = {
  limit: `La version gratuite de SeNote permet ${FREE_NOTEBOOK_LIMIT} cahiers. Passe à Premium pour en créer autant que tu veux.`,
  locked: `Ce cahier est en lecture seule : la version gratuite permet de modifier ${FREE_NOTEBOOK_LIMIT} cahiers. Tes données sont intactes et tu peux toujours les exporter en PDF.`,
  voice: 'Parle à SeNia au lieu d’écrire : la voix est transcrite pour toi. Réservée aux comptes Premium.',
  audio: 'SeNia peut écouter tes enregistrements et les transcrire. Réservé aux comptes Premium.',
  account: 'Tout SeNote, sans limite et sans publicité.',
};

/** Écran d'abonnement SeNote Premium. Le paiement (Wave) viendra plus tard. */
const PremiumDialog = ({ reason, onClose }) => {
  useEffect(() => {
    if (reason) track('premium_viewed');
  }, [reason]);
  return (
  <Dialog open={Boolean(reason)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-4xl overflow-y-auto pt-8" hideClose>
      <DialogClose asChild>
        <IconButton icon={X} label="Fermer" className="absolute right-2 top-2" />
      </DialogClose>
      <DialogHeader className="pr-10">
        <DialogTitle>SeNote Premium</DialogTitle>
        <DialogDescription>{MESSAGES[reason] || MESSAGES.account}</DialogDescription>
      </DialogHeader>
      <PlanCards className="py-3" disabled={!PAYMENT_PAGE_URL} onChoose={(id) => openPaymentPage(id)} />
      {!PAYMENT_PAGE_URL ? <p className="text-center type-footnote text-ui-label-2">Le paiement arrive bientôt.</p> : null}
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
};

export default PremiumDialog;
