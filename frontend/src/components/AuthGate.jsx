import React, { useState } from 'react';
import EntryScreen, { LegalLinks } from './entry/EntryScreen';
import ActionButton from './ui/action-button';
import { isSupabaseConfigured } from '../lib/supabase';
import { isSchoolEdition } from '../lib/edition';
import { hasNotebooksWithoutAccount } from '../lib/dataStore';
import { useAuth } from '../context/AuthContext';
import { SUPPORT_EMAIL } from '../lib/support';

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

const LoginScreen = ({ onLater }) => {
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };
  return (
    <EntryScreen footer={<LegalLinks />}>
      <ActionButton variant="secondary" className="entry-action entry-cta w-full" onClick={start} disabled={busy}>
        <span className="entry-google">
          <GoogleMark />
        </span>
        Se connecter avec Google
      </ActionButton>
      {onLater ? (
        <ActionButton variant="plain" className="mt-1 w-full" onClick={onLater}>Ouvrir mes cahiers sans me connecter</ActionButton>
      ) : null}
      <p className="entry-note type-footnote text-ui-label-2">
        {onLater
          ? 'Les cahiers de cet appareil rejoindront le premier compte Google connecté. Rien n’est effacé.'
          : 'Une fois connecté, tes cahiers s’ouvrent aussi sans Internet.'}
      </p>
      <details className="type-footnote text-ui-label-2">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Compte Google perdu ?</summary>
        <p>
          Récupère-le sur <span className="font-medium">accounts.google.com/signin/recovery</span> : tes cahiers sont dans son Drive.
          Bloqué ? Écris à <span className="break-all font-medium">{SUPPORT_EMAIL}</span>.
        </p>
      </details>
    </EntryScreen>
  );
};

/**
 * Retour de paiement lancé depuis l'app Android : cette page s'ouvre dans le navigateur,
 * qui n'est pas forcément connecté. Rien n'y est activé : l'app vérifie elle-même.
 */
const isPaymentReturnForApp = () => {
  const params = new URLSearchParams(window.location.search);
  return params.has('paiement') && params.get('app') === '1';
};

const ReturnToApp = () => (
  <EntryScreen>
    <h2 className="entry-text type-headline">Retourne dans SeNote</h2>
    <p className="mt-1 type-body text-ui-label-2">
      Ferme cette page pour revenir dans l’application : ton paiement y sera vérifié.
    </p>
  </EntryScreen>
);

/**
 * Porte de connexion : un compte Google partout, dans les deux éditions. Seule exception, pour ne jamais retenir les
 * cahiers de quelqu'un : un appareil de l'édition école qui en contient, écrits sans compte avant la 2.28, peut encore les ouvrir.
 */
const AuthGate = ({ children }) => {
  const { ready, user } = useAuth();
  const [later, setLater] = useState(false);
  if (isPaymentReturnForApp()) return <ReturnToApp />;
  if (!isSupabaseConfigured) {
    return (
      <EntryScreen>
        <h2 className="entry-text type-headline">Connexion indisponible</h2>
        <p className="mt-1 type-body text-ui-label-2">
          La configuration de la connexion est absente de cette version de l’app.
        </p>
      </EntryScreen>
    );
  }
  if (!ready) return <div className="min-h-dvh bg-ui-canvas" aria-busy="true" />;
  if (!user && later) return children;
  if (!user) return <LoginScreen onLater={isSchoolEdition() && hasNotebooksWithoutAccount() ? () => setLater(true) : undefined} />;
  return children;
};

export default AuthGate;
