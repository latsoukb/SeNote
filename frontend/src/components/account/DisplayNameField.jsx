import React, { useState } from 'react';
import { toast } from 'sonner';
import { accountInfo, useAuth } from '../../context/AuthContext';
import { useDisplayName } from '../../lib/displayName';
import { friendlyError } from '../../lib/friends/logic';
import ActionButton from '../ui/action-button';

/** « Mon nom affiché » : celui que voient les amis, les groupes et le professeur. Jamais l'e-mail. */
const DisplayNameField = ({ onSaved, className = '' }) => {
  const { user } = useAuth();
  const { name, save } = useDisplayName(user?.id);
  const [typed, setTyped] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const google = accountInfo(user).name;
  const current = name || (google.includes('@') ? '' : google);
  const value = typed ?? current;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await save(value);
      setTyped(null);
      toast.success('Nom enregistré', { description: saved });
      onSaved?.(saved);
    } catch (err) {
      toast.error('Nom non enregistré', { description: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={className}>
      <label htmlFor="display-name" className="type-footnote font-semibold text-ui-label-2">Mon nom affiché</label>
      <div className="mt-1 flex gap-2">
        <input
          id="display-name"
          value={value}
          maxLength={40}
          autoComplete="nickname"
          placeholder="Prénom et nom"
          onChange={(e) => setTyped(e.target.value)}
          className="field-input min-h-11 min-w-0 flex-1 rounded-xl bg-ui-fill/15 px-3 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
        />
        <ActionButton type="submit" variant="primary" disabled={busy || value.trim().length < 2 || value.trim() === current}>
          Enregistrer
        </ActionButton>
      </div>
      <p className="mt-1 type-footnote text-ui-label-2">Visible par tes amis, tes groupes et ton professeur.</p>
    </form>
  );
};

export default DisplayNameField;
