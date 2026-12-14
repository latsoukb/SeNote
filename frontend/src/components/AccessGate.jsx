import React, { useState } from 'react';
import GateScreen from './ui/gate-screen';
import { isKioskApp } from '../lib/platform';

const BETA_PIN = process.env.REACT_APP_BETA_PIN || '';
const SESSION_KEY = 'senote-beta-access';

const AccessGate = ({ children }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [granted, setGranted] = useState(() => {
    if (!BETA_PIN) return true;
    try {
      return sessionStorage.getItem(SESSION_KEY) === BETA_PIN;
    } catch {
      return false;
    }
  });

  if (!BETA_PIN || granted || isKioskApp()) return children;

  const submit = (e) => {
    e.preventDefault();
    if (pin.trim() === BETA_PIN) {
      try {
        sessionStorage.setItem(SESSION_KEY, BETA_PIN);
      } catch {
        /* ignore */
      }
      setGranted(true);
      setError(false);
      return;
    }
    setError(true);
  };

  return (
    <GateScreen
      title="Accès bêta privé"
      description="Entrez le code fourni par l’équipe SeNote pour tester l’application."
      value={pin}
      onChange={(e) => {
        setPin(e.target.value);
        setError(false);
      }}
      onSubmit={submit}
      error={error}
      placeholder="Code d’accès"
      submitLabel="Entrer"
      inputProps={{ inputMode: 'numeric', autoComplete: 'one-time-code' }}
    />
  );
};

export default AccessGate;
