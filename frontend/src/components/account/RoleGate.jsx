import React, { useState } from 'react';
import EntryScreen, { LegalLinks } from '../entry/EntryScreen';
import ActionButton from '../ui/action-button';
import { useAccountRole } from '../../context/AccountRoleContext';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../lib/roles';
import { userMessage } from '../../lib/userMessage';

/** À l'inscription : tant que le compte n'a pas de rôle, on le demande avant d'ouvrir l'app. */
const RoleChoice = () => {
  const { choose } = useAccountRole();
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const pick = async (role) => {
    setBusy(role);
    setError('');
    try {
      await choose(role);
    } catch (e) {
      setError(userMessage(e, 'Impossible pour le moment. Réessaie.'));
      setBusy(null);
    }
  };
  return (
    <EntryScreen footer={<LegalLinks />}>
      <h2 className="entry-text type-headline">Qui es-tu ?</h2>
      <p className="mb-3 mt-1 type-footnote text-ui-label-2">Ce choix est lié à ton compte Google.</p>
      <div className="space-y-2">
        {ROLES.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => pick(r.id)}
            disabled={Boolean(busy)}
            aria-busy={busy === r.id}
            className="block min-h-14 w-full rounded-2xl bg-ui-fill/15 px-4 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-60"
          >
            <span className="block type-headline">{r.label}</span>
            <span className="block type-footnote text-ui-label-2">{r.detail}</span>
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="mt-2 type-footnote text-ui-destructive">{error}</p> : null}
      <ActionButton variant="plain" className="mt-2 w-full" onClick={signOut}>Changer de compte</ActionButton>
    </EntryScreen>
  );
};

const RoleGate = ({ children }) => {
  const { account, status } = useAccountRole();
  if (status === 'loading') return <div className="min-h-dvh bg-ui-canvas" aria-busy="true" />;
  if (status === 'ready' && !account?.role) return <RoleChoice />;
  return children;
};

export default RoleGate;
