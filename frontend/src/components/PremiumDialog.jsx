import React, { useEffect, useState } from 'react';
import { track } from '../lib/telemetry';
import { Check, X } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import Icon from './ui/icon';
import IconButton from './ui/icon-button';
import ActionButton from './ui/action-button';
import { FREE_NOTEBOOK_LIMIT } from '../lib/freemium';
import PlanCards from './PlanCards';
import PaymentStatus from './PaymentStatus';
import { useAuth } from '../context/AuthContext';
import { isNativeApp } from '../lib/platform';
import { isSchoolEdition } from '../lib/edition';
import { PAYMENT_PAGE_URL, isPaymentEnabled, openPaymentPage, startCheckout } from '../lib/payments';
import { userMessage } from '../lib/userMessage';
import { TABLET_PREMIUM } from '../lib/school/tablet';
import { SUPPORT_EMAIL } from '../lib/support';

const MESSAGES = {
  limit: `La version gratuite de SeNote permet ${FREE_NOTEBOOK_LIMIT} cahiers. Passe à Premium pour en créer autant que tu veux.`,
  locked: `Ce cahier est en lecture seule : la version gratuite permet de modifier ${FREE_NOTEBOOK_LIMIT} cahiers. Tes données sont intactes et tu peux toujours les exporter en PDF.`,
  voice: 'Parle à SeNia au lieu d’écrire : la voix est transcrite pour toi. Réservée aux comptes Premium.',
  audio: 'SeNia peut écouter tes enregistrements et les transcrire. Réservé aux comptes Premium.',
  account: 'Tout SeNote, sans limite et sans publicité.',
  renew: 'Renouvelle ton abonnement : tes cahiers restent exactement où tu les as laissés.',
};

/** Écran d'abonnement SeNote Premium. */
const PremiumDialog = ({ reason, onClose, onConfirmed }) => {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState(null);
  useEffect(() => {
    if (reason) track('premium_viewed');
    setBusy(false);
    setError('');
    setReference(null);
  }, [reason]);

  // Sur Android, une page de paiement web configurée garde la priorité sur le paiement depuis l'app.
  const inApp = isPaymentEnabled && !(PAYMENT_PAGE_URL && isNativeApp());
  const choose = async (plan) => {
    if (!inApp) {
      openPaymentPage(plan);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ref = await startCheckout(plan, user?.id);
      if (isNativeApp()) {
        setReference(ref);
        setBusy(false);
      }
    } catch (e) {
      setError(userMessage(e));
      setBusy(false);
    }
  };
  const available = inApp || Boolean(PAYMENT_PAGE_URL);
  const school = isSchoolEdition();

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
      {reference ? (
        <PaymentStatus reference={reference} onConfirmed={onConfirmed} onClose={onClose} />
      ) : school ? (
        <p className="py-3 type-body">
          Chaque tablette SeNote neuve a son « {TABLET_PREMIUM} ». S’il manque ici, connecte le Wi‑Fi, puis écris à {SUPPORT_EMAIL} si
          rien ne change. Un abonnement pris avec ton compte Google vaut sur tous tes appareils.
        </p>
      ) : (
        <PlanCards className="py-3" disabled={!available || busy} onChoose={choose} />
      )}
      {!available && !school ? <p className="text-center type-footnote text-ui-label-2">Le paiement arrive bientôt.</p> : null}
      {busy ? (
        <p role="status" className="text-center type-footnote text-ui-label-2">
          Ouverture du paiement…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-center type-footnote text-ui-destructive">
          {error}
        </p>
      ) : null}
      <p className="flex items-start gap-2 type-footnote text-ui-label-2">
        <Icon icon={Check} size="menu" className="mt-0.5" />
        {school ? 'Sans Premium' : 'Si ton abonnement s’arrête'}, tes cahiers restent visibles et exportables en PDF : rien n’est jamais supprimé.
      </p>
      {!reference ? (
        <ActionButton variant="plain" onClick={onClose}>
          {school ? 'Fermer' : 'Plus tard'}
        </ActionButton>
      ) : null}
    </DialogContent>
  </Dialog>
  );
};

export default PremiumDialog;
