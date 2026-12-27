import React, { useEffect, useState } from 'react';
import { Check, LogOut, MessageCircle, Pencil, UserMinus, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useFriends } from '../../context/FriendsContext';
import { useAuth } from '../../context/AuthContext';
import { fold, friendlyError, presenceLabel } from '../../lib/friends/logic';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import ConfirmDialog from '../ui/confirm-dialog';
import IconButton from '../ui/icon-button';
import FriendAvatar from './FriendAvatar';

export const GroupAvatar = ({ size = 44 }) => (
  <span
    aria-hidden="true"
    className="flex shrink-0 items-center justify-center rounded-full bg-brand-500/15 text-brand-700 dark:bg-brand-400/20 dark:text-brand-200"
    style={{ width: size, height: size }}
  >
    <Users size={Math.round(size * 0.48)} />
  </span>
);

const FIELD = 'field-input min-h-11 w-full min-w-0 rounded-xl bg-ui-fill/15 px-4 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500';
const ROW = 'flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500 [@media(hover:hover)]:hover:bg-ui-fill/10';
const attempt = (fn) => fn().catch((e) => toast.error('Action impossible', { description: friendlyError(e) }));

/** Choisir des amis (un seul avec `onPick`, plusieurs avec `selected`). */
const FriendPicker = ({ list, selected, onToggle, onPick }) => {
  const [query, setQuery] = useState('');
  const shown = list.filter((f) => fold(f.display_name).includes(fold(query)));
  return (
    <>
      {list.length > 6 ? (
        <input aria-label="Chercher un ami" placeholder="Chercher un ami" value={query} onChange={(e) => setQuery(e.target.value)} className={cn(FIELD, 'mb-2')} />
      ) : null}
      {list.length === 0 ? <p className="py-4 type-callout text-ui-label-2">Aucun ami à ajouter. Ajoute d’abord un ami dans l’onglet Amis.</p> : null}
      <ul>
        {shown.map((f) => {
          const on = selected?.has(f.user_id);
          return (
            <li key={f.user_id}>
              <button
                type="button"
                className={ROW}
                role={selected ? 'checkbox' : undefined}
                aria-checked={selected ? on : undefined}
                onClick={() => (selected ? onToggle(f.user_id) : onPick(f))}
              >
                <FriendAvatar name={f.display_name} url={f.avatar_url} size={40} />
                <span className="min-w-0 flex-1 truncate type-callout font-medium">{f.display_name}</span>
                {selected ? (
                  <span className={cn('flex h-6 w-6 items-center justify-center rounded-full', on ? 'bg-brand-600 text-white' : 'border border-ui-separator')}>
                    {on ? <Check size={16} aria-hidden="true" /> : null}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
};

const useSelection = (open) => {
  const [selected, setSelected] = useState(() => new Set());
  useEffect(() => {
    if (!open) setSelected(new Set());
  }, [open]);
  const toggle = (id) => setSelected((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  return [selected, toggle];
};

export const NewChatSheet = ({ open, onOpenChange, onPick }) => {
  const { friends } = useFriends();
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Nouvelle discussion" description="Écris à l’un de tes amis.">
      <FriendPicker list={friends} onPick={(f) => { onOpenChange(false); onPick(f); }} />
    </BottomSheet>
  );
};

export const NewGroupSheet = ({ open, onOpenChange, onCreated }) => {
  const { friends, createGroup } = useFriends();
  const [name, setName] = useState('');
  const [selected, toggle] = useSelection(open);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) setName('');
  }, [open]);
  const create = async () => {
    setBusy(true);
    try {
      const id = await createGroup(name, [...selected]);
      onOpenChange(false);
      onCreated(id);
    } catch (e) {
      toast.error('Groupe non créé', { description: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Nouveau groupe"
      description="Tu en seras responsable : toi seul pourras ajouter ou retirer des membres."
      footer={
        <ActionButton variant="primary" icon={Users} disabled={busy || !name.trim() || selected.size === 0} onClick={create}>
          Créer le groupe{selected.size ? ` (${selected.size + 1})` : ''}
        </ActionButton>
      }
    >
      <input aria-label="Nom du groupe" placeholder="Nom du groupe" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={cn(FIELD, 'mb-3')} />
      <FriendPicker list={friends} selected={selected} onToggle={toggle} />
    </BottomSheet>
  );
};

export const GroupInfoSheet = ({ open, onOpenChange, groupId, onGone, onOpenPerson }) => {
  const { user } = useAuth();
  const { groups, members, friends, people, presence, addMembers, removeMember, renameGroup, leaveGroup, request, block, report } = useFriends();
  const group = groups.find((g) => g.id === groupId);
  const list = members[groupId] || [];
  const owner = Boolean(group?.is_owner);
  const [name, setName] = useState(null);
  const [adding, setAdding] = useState(false);
  const [selected, toggle] = useSelection(open && adding);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [stranger, setStranger] = useState(null);
  useEffect(() => {
    if (!open) {
      setName(null);
      setAdding(false);
      setStranger(null);
    }
  }, [open]);
  const addable = friends.filter((f) => !list.some((m) => m.user_id === f.user_id));
  const sent = new Set([...people.values()].filter((p) => p.status === 'pending').map((p) => p.user_id));

  return (
    <>
      <BottomSheet open={open} onOpenChange={onOpenChange} title={group?.name || 'Groupe'} description={`${list.length} membres`}>
        {adding ? (
          <>
            <FriendPicker list={addable} selected={selected} onToggle={toggle} />
            <div className="flex justify-end gap-2 py-2">
              <ActionButton variant="plain" onClick={() => setAdding(false)}>Annuler</ActionButton>
              <ActionButton variant="primary" disabled={!selected.size} onClick={() => attempt(async () => { await addMembers(groupId, [...selected]); setAdding(false); })}>
                Ajouter
              </ActionButton>
            </div>
          </>
        ) : (
          <>
            {owner ? (
              name === null ? (
                <div className="mb-2 flex flex-wrap gap-2">
                  <ActionButton icon={UserPlus} onClick={() => setAdding(true)}>Ajouter des amis</ActionButton>
                  <ActionButton icon={Pencil} onClick={() => setName(group.name)}>Renommer</ActionButton>
                </div>
              ) : (
                <form
                  className="mb-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    attempt(async () => { await renameGroup(groupId, name); setName(null); });
                  }}
                >
                  <input aria-label="Nom du groupe" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={FIELD} />
                  <ActionButton type="submit" variant="primary" disabled={!name.trim()}>Enregistrer</ActionButton>
                </form>
              )
            ) : null}
            <ul>
              {list.map((m) => {
                const mine = m.user_id === user?.id;
                const friend = people.get(m.user_id)?.status === 'accepted';
                return (
                  <li key={m.user_id}>
                    <div className="flex min-h-14 items-center gap-3 px-2 py-1.5">
                      <FriendAvatar name={m.display_name} url={m.avatar_url} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate type-callout font-medium">{mine ? 'Toi' : m.display_name}</p>
                        <p className="truncate type-footnote text-ui-label-2">
                          {[m.is_owner ? 'Responsable' : null, presenceLabel(presence.get(m.user_id))].filter(Boolean).join(' · ') || 'Membre'}
                        </p>
                      </div>
                      {friend ? (
                        <IconButton icon={MessageCircle} label={`Écrire à ${m.display_name}`} onClick={() => { onOpenChange(false); onOpenPerson?.(m.user_id); }} />
                      ) : !mine ? (
                        <ActionButton variant="plain" onClick={() => setStranger(stranger === m.user_id ? null : m.user_id)}>Options</ActionButton>
                      ) : null}
                      {owner && !mine ? <IconButton icon={UserMinus} label={`Retirer ${m.display_name} du groupe`} onClick={() => setRemoving(m)} /> : null}
                    </div>
                    {stranger === m.user_id ? (
                      <div className="flex flex-wrap justify-end gap-2 pb-2">
                        <ActionButton
                          disabled={sent.has(m.user_id)}
                          onClick={() => attempt(async () => { await request(m.user_id); toast.success('Demande envoyée'); })}
                        >
                          {sent.has(m.user_id) ? 'Demande envoyée' : 'Ajouter en ami'}
                        </ActionButton>
                        <ActionButton onClick={() => attempt(async () => { await report(m.user_id, `Signalé depuis le groupe « ${group?.name} »`); toast.success('Signalement envoyé, merci'); })}>
                          Signaler
                        </ActionButton>
                        <ActionButton variant="destructive" onClick={() => attempt(async () => { await block(m.user_id); toast.success(`${m.display_name} bloqué`); })}>
                          Bloquer
                        </ActionButton>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <ActionButton variant="plain" icon={LogOut} className="mt-2 !text-ui-destructive" onClick={() => setLeaving(true)}>
              Quitter le groupe
            </ActionButton>
          </>
        )}
      </BottomSheet>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={`Quitter « ${group?.name} » ?`}
        description="Tu ne verras plus ses messages. Le responsable pourra t’y remettre."
        confirmLabel="Quitter"
        onConfirm={() => attempt(async () => { onOpenChange(false); await leaveGroup(groupId); onGone?.(); })}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Retirer ${removing?.display_name} du groupe ?`}
        description="Cette personne ne verra plus les messages du groupe."
        confirmLabel="Retirer"
        onConfirm={() => attempt(() => removeMember(groupId, removing.user_id))}
      />
    </>
  );
};
