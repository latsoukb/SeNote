import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Clock, UserMinus, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { useCollab } from '../../context/CollabContext';
import BottomSheet from '../ui/bottom-sheet';
import EmptyState from '../ui/empty-state';
import Icon from '../ui/icon';
import FriendAvatar from '../friends/FriendAvatar';

const ROLE_LABEL = { owner: 'Propriétaire', editor: 'Peut modifier', viewer: 'Lecture seule' };

const Row = ({ name, url, detail, children }) => (
  <li className="flex min-h-14 items-center gap-3 rounded-2xl px-1 py-1.5">
    <FriendAvatar name={name} url={url} size={44} />
    <div className="min-w-0 flex-1">
      <p className="truncate type-callout font-semibold text-ui-label">{name}</p>
      {detail ? <p className="truncate type-footnote text-ui-label-2">{detail}</p> : null}
    </div>
    {children}
  </li>
);

const Pill = ({ icon, children, onClick, disabled, tone = 'primary', label }) => (
  <motion.button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    whileTap={{ scale: PRESS_SCALE }}
    transition={SPRING_PRESS}
    className={
      'inline-flex min-h-11 select-none items-center gap-1.5 rounded-full px-4 type-footnote font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 ' +
      (tone === 'primary' ? 'bg-brand-600 text-white' : 'bg-ui-fill/15 text-ui-label')
    }
  >
    {icon ? <Icon icon={icon} size="menu" /> : null}
    {children}
  </motion.button>
);

/**
 * « Inviter un ami » dans un cahier : la liste des amis, l'état de chacun (invité, membre) et un geste
 * pour retirer l'accès. Le cahier devient partagé à la première invitation. Seul le propriétaire invite.
 */
const InviteSheet = ({ target, onClose, friends }) => {
  const { share, actions, members } = useCollab();
  const nb = target || null;
  const [id, setId] = useState(null);
  const [sent, setSent] = useState([]);
  const [busy, setBusy] = useState(null);
  const isOwner = !nb?.collab || nb.collab.role === 'owner';

  useEffect(() => {
    setId(nb?.collab ? nb.id : null);
    setSent([]);
    setBusy(null);
  }, [nb]);

  const load = useCallback(
    async (collabId) => {
      try {
        const [list, inv] = await Promise.all([actions.members(collabId), isOwner ? actions.sentInvites(collabId) : []]);
        setSent(inv);
        return list;
      } catch {
        return null;
      }
    },
    [actions, isOwner]
  );
  useEffect(() => {
    if (id && nb) load(id);
  }, [id, nb, load]);

  const list = (id && members[id]) || [];
  const memberOf = new Map(list.map((m) => [m.user_id, m]));
  const invitedOf = new Map(sent.map((s) => [s.user_id, s]));

  const invite = async (friend) => {
    setBusy(friend.user_id);
    try {
      let collabId = id;
      if (!collabId) {
        collabId = await share(nb);
        setId(collabId);
      }
      await actions.invite(collabId, friend.user_id, 'viewer');
      await load(collabId);
      toast.success(`Invitation envoyée à ${friend.display_name}`, { description: 'Il la retrouvera dans ses Reçus.' });
    } catch {
      /* message déjà affiché */
    }
    setBusy(null);
  };
  const remove = async (userId, name) => {
    setBusy(userId);
    try {
      await actions.revoke(id, userId);
      await load(id);
      toast(`${name} n’a plus accès au cahier`);
    } catch {
      /* message déjà affiché */
    }
    setBusy(null);
  };
  const cancel = async (inviteId) => {
    setBusy(inviteId);
    try {
      await actions.cancelInvite(inviteId);
      await load(id);
    } catch {
      /* message déjà affiché */
    }
    setBusy(null);
  };

  const others = list.filter((m) => !m.is_me);
  return (
    <BottomSheet
      open={Boolean(nb)}
      onOpenChange={(o) => !o && onClose()}
      title="Inviter dans le cahier"
      description={nb ? `« ${nb.title} » · lecture seule : on voit tes modifications en direct, sans pouvoir écrire.` : undefined}
    >
      {!isOwner ? (
        <ul className="space-y-0.5 pb-2">
          {list.map((m) => (
            <Row key={m.user_id} name={m.display_name} url={m.avatar_url} detail={m.is_me ? `Toi · ${ROLE_LABEL[m.role]}` : ROLE_LABEL[m.role]} />
          ))}
        </ul>
      ) : friends.length === 0 ? (
        <EmptyState icon={Users} title="Aucun ami pour l’instant" className="py-8">
          Ajoute un ami dans la rubrique Amis de la bibliothèque, puis reviens l’inviter.
        </EmptyState>
      ) : (
        <ul className="space-y-0.5 pb-2">
          {friends.map((f) => {
            const member = memberOf.get(f.user_id);
            const invited = invitedOf.get(f.user_id);
            return (
              <Row
                key={f.user_id}
                name={f.display_name}
                url={f.avatar_url}
                detail={member ? ROLE_LABEL[member.role] : invited ? 'Invitation en attente' : undefined}
              >
                {member ? (
                  <Pill tone="quiet" icon={UserMinus} disabled={busy === f.user_id} onClick={() => remove(f.user_id, f.display_name)} label={`Retirer ${f.display_name}`}>
                    Retirer
                  </Pill>
                ) : invited ? (
                  <Pill tone="quiet" icon={Clock} disabled={busy === invited.id} onClick={() => cancel(invited.id)} label={`Annuler l’invitation de ${f.display_name}`}>
                    Annuler
                  </Pill>
                ) : (
                  <Pill icon={UserPlus} disabled={busy === f.user_id} onClick={() => invite(f)} label={`Inviter ${f.display_name}`}>
                    Inviter
                  </Pill>
                )}
              </Row>
            );
          })}
        </ul>
      )}
      {isOwner && others.length > 0 ? (
        <p className="flex items-center gap-1.5 px-1 pb-1 type-footnote text-ui-label-2">
          <Icon icon={Check} size="menu" />
          {others.length} {others.length > 1 ? 'personnes ont' : 'personne a'} accès à ce cahier.
        </p>
      ) : null}
    </BottomSheet>
  );
};

export default InviteSheet;
