import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { toast } from 'sonner';
import { useFriends } from '../../context/FriendsContext';
import * as api from '../../lib/friends/api';
import { friendlyError, parseLookup } from '../../lib/friends/logic';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import FriendAvatar from './FriendAvatar';

const OUTCOME = {
  pending: 'Demande envoyée. Elle apparaîtra chez cette personne.',
  accepted: 'Vous êtes maintenant amis.',
  already_friends: 'Vous êtes déjà amis.',
};

/** Ajouter un ami par e-mail ou code d'ami : on voit la personne avant d'envoyer la demande. */
const AddFriendDialog = ({ open, onOpenChange }) => {
  const { request } = useFriends();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState(undefined); // undefined : pas cherché · null : introuvable · objet
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setText('');
      setFound(undefined);
      setOutcome(null);
      setError('');
      setBusy(false);
    }
  }, [open]);

  const parsed = parseLookup(text);

  const search = async (e) => {
    e?.preventDefault();
    if (!parsed || busy) return;
    setBusy(true);
    setError('');
    setOutcome(null);
    try {
      setFound((await api.findUser(parsed.value)) || null);
    } catch (err) {
      setFound(undefined);
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    setBusy(true);
    try {
      const status = await request(found.id);
      setOutcome(OUTCOME[status] || OUTCOME.pending);
      if (status === 'accepted') toast.success(`${found.display_name} est maintenant ton ami`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Ajouter un ami"
      description="Entre son adresse e-mail ou son code d’ami (8 caractères)."
    >
      <form onSubmit={search} className="flex gap-2 pb-2">
        <label className="sr-only" htmlFor="friend-lookup">Adresse e-mail ou code d’ami</label>
        <input
          id="friend-lookup"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFound(undefined);
            setOutcome(null);
            setError('');
          }}
          placeholder="prenom@exemple.com ou ABCD-EFGH"
          inputMode="email"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          className="field-input min-h-11 min-w-0 flex-1 rounded-xl bg-ui-fill/15 px-4 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
        />
        <ActionButton type="submit" variant="primary" icon={Search} disabled={!parsed || busy}>
          Chercher
        </ActionButton>
      </form>

      <div aria-live="polite" className="min-h-[5.5rem] pb-3">
        {error ? <p className="px-1 type-callout text-ui-destructive">{error}</p> : null}
        {found === null ? (
          <p className="px-1 type-callout text-ui-label-2">
            Personne ne correspond. Vérifie l’adresse ou le code, et demande-lui d’ouvrir SeNote au moins une fois.
          </p>
        ) : null}
        {found ? (
          <div className="flex items-center gap-3 rounded-2xl bg-ui-fill/10 p-3">
            <FriendAvatar name={found.display_name} url={found.avatar_url} size={48} />
            <div className="min-w-0 flex-1">
              <p className="truncate type-headline">{found.display_name}</p>
              <p className="type-footnote text-ui-label-2">{outcome || 'Sur SeNote'}</p>
            </div>
            {!outcome ? (
              <ActionButton variant="primary" disabled={busy} onClick={invite}>
                Demander
              </ActionButton>
            ) : null}
          </div>
        ) : null}
      </div>
    </BottomSheet>
  );
};

export default AddFriendDialog;
