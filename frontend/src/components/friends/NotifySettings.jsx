import React, { useState } from 'react';
import { Bell } from 'lucide-react';
import { toast } from 'sonner';
import { disablePush, enablePush, pushState, undecided } from '../../lib/push/push';
import ActionButton from '../ui/action-button';
import Icon from '../ui/icon';
import ToggleSwitch from '../ui/toggle-switch';

const LATER = 'senote-push-later';
const dismissed = () => {
  try {
    return localStorage.getItem(LATER) === '1';
  } catch {
    return false;
  }
};
const IOS_HELP = 'Sur iPhone et iPad : Partager, puis « Sur l’écran d’accueil ». Ouvre SeNote depuis cette icône.';

const usePush = () => {
  const [state, setState] = useState(pushState);
  const change = (fn) =>
    fn()
      .then(setState)
      .catch(() => {
        setState(pushState());
        toast.error('Réglage non enregistré', { description: 'Vérifie ta connexion, puis réessaie.' });
      });
  return { state, enable: () => change(enablePush), disable: () => change(disablePush) };
};

/** Proposition unique, avant la question du navigateur. « Plus tard » ne revient pas : le réglage reste dans Amis. */
export const NotifyCard = () => {
  const { state, enable } = usePush();
  const [hidden, setHidden] = useState(dismissed);
  const install = state === 'install';
  if (hidden || !(install || (state === 'off' && undecided()))) return null;
  const later = () => {
    try {
      localStorage.setItem(LATER, '1');
    } catch {
      /* masquée pour cette visite */
    }
    setHidden(true);
  };
  return (
    <section className="mb-3 rounded-2xl bg-ui-fill/10 p-4" aria-label="Activer les notifications">
      <p className="flex items-center gap-2 type-callout font-semibold">
        <Icon icon={Bell} size="bar" />
        Être prévenu quand SeNote est fermé
      </p>
      <p className="mt-1 type-footnote text-ui-label-2">
        {install ? IOS_HELP : 'Messages et invitations de tes amis, cahiers reçus, rappels de ton emploi du temps.'}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <ActionButton variant="plain" onClick={later}>Plus tard</ActionButton>
        {install ? null : <ActionButton variant="primary" onClick={enable}>Activer</ActionButton>}
      </div>
    </section>
  );
};

export const NotifyToggle = () => {
  const { state, enable, disable } = usePush();
  if (state === 'unsupported') return null;
  const help = {
    install: IOS_HELP,
    denied: 'Bloquées dans les réglages du navigateur pour ce site. La pastille reste visible dans SeNote.',
  }[state];
  return (
    <section className="mb-5 rounded-2xl bg-ui-fill/10 px-4 py-2" aria-label="Notifications">
      <label className="flex min-h-11 items-center justify-between gap-3 type-callout">
        <span>Notifications (messages, invitations, rappels)</span>
        <ToggleSwitch
          checked={state === 'on'}
          disabled={Boolean(help)}
          onCheckedChange={(v) => (v ? enable() : disable())}
          aria-label="Notifications (messages, invitations, rappels)"
        />
      </label>
      {help ? <p className="pb-2 type-footnote text-ui-label-2">{help}</p> : null}
    </section>
  );
};
