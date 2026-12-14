import React, { useCallback, useEffect, useState } from 'react';
import GateScreen from './ui/gate-screen';
import { hasStudentLockPin, verifyStudentLockPin } from '../lib/studentScreenLock';
import { getKioskStatus } from '../lib/kioskLock';
import { isNativeApp } from '../lib/platform';

const SESSION_KEY = 'senote-student-unlocked';

/** Verrou SeNote in-app — uniquement sans Device Owner (sinon verrou Android). */
const StudentScreenLockGate = ({ children }) => {
  const [checking, setChecking] = useState(true);
  const [required, setRequired] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const check = useCallback(async () => {
    if (!isNativeApp()) {
      setRequired(false);
      setChecking(false);
      return;
    }
    try {
      const status = await getKioskStatus();
      if (status.deviceOwner) {
        setRequired(false);
        return;
      }
      const hasPin = await hasStudentLockPin();
      const unlocked = sessionStorage.getItem(SESSION_KEY) === '1';
      setRequired(hasPin && !unlocked);
    } catch {
      setRequired(false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  if (!isNativeApp() || checking) return children;
  if (!required) return children;

  const submit = async (event) => {
    event.preventDefault();
    const ok = await verifyStudentLockPin(pin);
    if (!ok) {
      setError(true);
      return;
    }
    sessionStorage.setItem(SESSION_KEY, '1');
    setRequired(false);
    setError(false);
  };

  return (
    <GateScreen
      fixed
      title="Tablette verrouillée"
      description="Entrez votre code pour ouvrir SeNote."
      value={pin}
      onChange={(e) => {
        setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
        setError(false);
      }}
      onSubmit={submit}
      error={error}
      placeholder="Votre code"
      submitLabel="Déverrouiller"
      inputProps={{ inputMode: 'numeric', autoComplete: 'off' }}
    />
  );
};

export default StudentScreenLockGate;
