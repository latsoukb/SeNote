import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CircleAlert, CircleCheck, Clock, LoaderCircle } from 'lucide-react';
import Icon from './ui/icon';
import ActionButton from './ui/action-button';
import { SPRING } from '@/lib/motion';
import { isNativeApp } from '../lib/platform';
import { forgetPayment, verifyPayment } from '../lib/payments';

const POLL_MS = 4000;
const MAX_POLLS = 30; // environ 2 minutes, puis on attend un geste

const VIEWS = {
  checking: { icon: LoaderCircle, spin: true, title: 'Vérification du paiement…', text: 'Un instant.' },
  pending: {
    icon: Clock,
    title: 'En attente de la confirmation',
    text: 'Termine le paiement avec Wave ou Orange Money. Premium s’active dès qu’il est confirmé.',
  },
  unfinished: {
    icon: CircleAlert,
    title: 'Paiement non terminé',
    text: 'Premium n’est pas activé. Tu peux réessayer. Si tu as été débité, touche « Vérifier ».',
  },
  confirmed: { icon: CircleCheck, title: 'Premium est activé', text: 'Merci ! Tout SeNote est à toi.' },
  failed: {
    icon: CircleAlert,
    title: 'Le paiement n’a pas abouti',
    text: 'Premium n’est pas activé. Tu peux réessayer.',
  },
  refunded: { icon: CircleAlert, title: 'Ce paiement a été remboursé', text: 'Il n’ajoute rien à ton compte.' },
  mismatch: {
    icon: CircleAlert,
    title: 'Ce paiement doit être vérifié',
    text: 'Premium n’est pas activé. Contacte-nous avec la référence ci-dessous.',
  },
  unreachable: {
    icon: CircleAlert,
    title: 'Vérification impossible pour le moment',
    text: 'Vérifie ta connexion. Si tu as payé, rien n’est perdu : touche « Vérifier ».',
  },
};

/**
 * Suivi d'un paiement, au retour dans l'app. L'état affiché vient toujours du serveur :
 * revenir de la page de paiement ne suffit jamais à activer Premium.
 */
const PaymentStatus = ({ reference, abandoned = false, onConfirmed, onClose }) => {
  const [state, setState] = useState('checking');
  const [checking, setChecking] = useState(false);
  const polls = useRef(0);
  const inFlight = useRef(false);
  const confirmed = useRef(onConfirmed);
  confirmed.current = onConfirmed;

  const check = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    try {
      const next = (await verifyPayment(reference)) || 'unreachable';
      setState(next === 'pending' && abandoned ? 'unfinished' : next);
      if (next === 'confirmed' || next === 'failed' || next === 'refunded') forgetPayment();
      if (next === 'confirmed') confirmed.current?.();
    } catch {
      setState('unreachable');
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }, [reference, abandoned]);

  useEffect(() => {
    polls.current = 0;
    setState('checking');
    check();
  }, [check]);

  const waiting = state === 'pending' || state === 'unreachable';
  useEffect(() => {
    if (!waiting) return undefined;
    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible' || polls.current >= MAX_POLLS) return;
      polls.current += 1;
      check();
    }, POLL_MS);
    return () => clearInterval(tick);
  }, [waiting, check]);

  // Retour dans l'app : vérification immédiate.
  useEffect(() => {
    if (state === 'confirmed') return undefined;
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      polls.current = 0;
      check();
    };
    document.addEventListener('visibilitychange', back);
    let listener;
    let gone = false;
    if (isNativeApp()) {
      import('@capacitor/browser').then(async ({ Browser }) => {
        const l = await Browser.addListener('browserFinished', back);
        if (gone) l.remove();
        else listener = l;
      });
    }
    return () => {
      gone = true;
      listener?.remove();
      document.removeEventListener('visibilitychange', back);
    };
  }, [state, check]);

  const view = VIEWS[state] || VIEWS.unreachable;
  const done = state === 'confirmed';
  return (
    <div role="status" aria-live="polite" className="material-panel rounded-2xl p-5 text-center">
      <motion.div key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={SPRING}>
        <Icon
          icon={view.icon}
          size="empty"
          className={`mx-auto ${done ? 'text-brand-600' : 'text-ui-label-2'} ${view.spin ? 'motion-safe:animate-spin' : ''}`}
        />
        <p className="mt-3 type-headline">{view.title}</p>
        <p className="mt-1 type-callout text-ui-label-2">{view.text}</p>
        {state === 'mismatch' ? <p className="mt-2 select-text break-all type-footnote">{reference}</p> : null}
      </motion.div>
      {state !== 'checking' ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {state === 'pending' || state === 'unfinished' || state === 'unreachable' ? (
            <ActionButton onClick={check} disabled={checking}>
              {checking ? 'Vérification…' : 'Vérifier'}
            </ActionButton>
          ) : null}
          <ActionButton variant={done ? 'primary' : 'plain'} onClick={onClose}>
            {done ? 'Continuer' : 'Fermer'}
          </ActionButton>
        </div>
      ) : null}
    </div>
  );
};

export default PaymentStatus;
