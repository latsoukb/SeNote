import React, { useState } from 'react';
import Logo from './Logo';
import ActionButton from './ui/action-button';
import { isPublicEdition } from '../lib/edition';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

const Screen = ({ children }) => (
  <div className="flex min-h-dvh items-center justify-center bg-ui-canvas px-4 text-ui-label">
    <div className="material-panel w-full max-w-sm rounded-3xl p-8 text-center">
      <div className="mb-6 flex justify-center">
        <Logo size="md" />
      </div>
      {children}
    </div>
  </div>
);

const LoginScreen = () => {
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
    <Screen>
      <h1 className="type-title">Bienvenue</h1>
      <p className="mb-6 mt-1 type-callout text-ui-label-2">
        Connecte-toi pour utiliser SeNote. Une fois connecté, l’app fonctionne aussi sans réseau.
      </p>
      <ActionButton variant="secondary" className="w-full" onClick={start} disabled={busy}>
        <GoogleMark />
        Se connecter avec Google
      </ActionButton>
      <p className="mt-4 type-caption text-ui-label-2">
        {[['confidentialite', 'Confidentialité'], ['conditions', 'Conditions']].map(([page, label]) => (
          <a key={page} className="mx-2 underline" href={`${process.env.PUBLIC_URL || ''}/${page}.html`} target="_blank" rel="noreferrer">
            {label}
          </a>
        ))}
      </p>
    </Screen>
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
  <Screen>
    <h1 className="type-title">Retourne dans SeNote</h1>
    <p className="mt-1 type-callout text-ui-label-2">
      Ferme cette page pour revenir dans l’application : ton paiement y sera vérifié.
    </p>
  </Screen>
);

/**
 * Porte de connexion de l'édition publique. En édition école : transparente,
 * aucun écran de connexion.
 */
const AuthGate = ({ children }) => {
  const { ready, user } = useAuth();
  if (!isPublicEdition()) return children;
  if (isPaymentReturnForApp()) return <ReturnToApp />;
  if (!isSupabaseConfigured) {
    return (
      <Screen>
        <h1 className="type-title">Connexion indisponible</h1>
        <p className="mt-1 type-callout text-ui-label-2">
          La configuration de la connexion est absente de cette version de l’app.
        </p>
      </Screen>
    );
  }
  if (!ready) return <div className="min-h-dvh bg-ui-canvas" aria-busy="true" />;
  if (!user) return <LoginScreen />;
  return children;
};

export default AuthGate;
