import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Check, Copy, Inbox, MessageCircle, RefreshCw, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { useFriends } from '../../context/FriendsContext';
import { useCollab } from '../../context/CollabContext';
import { useMediaQuery, WIDE_LAYOUT_QUERY } from '../../hooks/useMediaQuery';
import { formatFriendCode, formatMessageTime, friendlyError } from '../../lib/friends/logic';
import ActionButton from '../ui/action-button';
import ConfirmDialog from '../ui/confirm-dialog';
import EmptyState from '../ui/empty-state';
import Icon from '../ui/icon';
import IconButton from '../ui/icon-button';
import ToggleSwitch from '../ui/toggle-switch';
import AddFriendDialog from './AddFriendDialog';
import ChatThread from './ChatThread';
import FriendAvatar from './FriendAvatar';
import CrownBadge from '../CrownBadge';
import FriendMenu from './FriendActions';
import { NotifyCard, NotifyToggle } from './NotifySettings';

const Row = ({ onClick, children, label }) => (
  <motion.button
    type="button"
    whileTap={{ scale: PRESS_SCALE + 0.04 }}
    transition={SPRING_PRESS}
    onClick={onClick}
    aria-label={label}
    className="flex min-h-[3.5rem] w-full select-none items-center gap-3 rounded-2xl px-2 py-1.5 text-left outline-none transition-colors active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500 [@media(hover:hover)]:hover:bg-ui-fill/10"
  >
    {children}
  </motion.button>
);

const Badge = ({ n }) =>
  n > 0 ? (
    <span className="ml-1.5 min-w-5 rounded-full bg-ui-destructive px-1.5 text-center type-caption font-bold leading-5 text-white">{n}</span>
  ) : null;

const Segments = ({ value, onChange, items }) => (
  <div role="tablist" aria-label="Rubriques" className="mb-4 flex rounded-xl bg-ui-fill/15 p-0.5">
    {items.map((it) => (
      <button
        key={it.id}
        role="tab"
        type="button"
        aria-selected={value === it.id}
        onClick={() => onChange(it.id)}
        className={cn(
          'flex min-h-10 flex-1 items-center justify-center rounded-[0.6rem] px-2 type-callout outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-500',
          value === it.id ? 'bg-ui-surface font-semibold text-ui-label shadow-[0_1px_3px_rgb(0_0_0/0.12)]' : 'text-ui-label-2'
        )}
      >
        {it.label}
        <Badge n={it.badge} />
      </button>
    ))}
  </div>
);

/* ── Messages ── */
const Conversations = ({ onOpen, goFriends }) => {
  const { conversations, people, tiers } = useFriends();
  const rows = conversations.filter((c) => people.has(c.user_id));
  if (rows.length === 0) {
    return (
      <EmptyState icon={MessageCircle} title="Aucune discussion" className="py-10"
        action={<ActionButton variant="secondary" onClick={goFriends}>Voir mes amis</ActionButton>}>
        Écris à un ami depuis la liste de tes amis. Seuls tes amis peuvent t’écrire.
      </EmptyState>
    );
  }
  return (
    <ul className="space-y-0.5">
      {rows.map((c) => {
        const p = people.get(c.user_id);
        return (
          <li key={c.user_id}>
            <Row onClick={() => onOpen(p)} label={`Discussion avec ${p.display_name}`}>
              <FriendAvatar name={p.display_name} url={p.avatar_url} size={44} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className={cn('min-w-0 truncate type-callout', c.unread ? 'font-semibold' : 'font-medium')}>{p.display_name}</span>
                    <CrownBadge tier={tiers[c.user_id]} />
                  </span>
                  <span className="shrink-0 type-caption text-ui-label-3">{formatMessageTime(c.last_at)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={cn('min-w-0 flex-1 truncate type-footnote', c.unread ? 'text-ui-label' : 'text-ui-label-2')}>
                    {c.last_from_me ? 'Toi : ' : ''}{c.last_body}
                  </span>
                  {c.unread ? <span aria-label={`${c.unread} non lus`} className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600" /> : null}
                </span>
              </span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
};

/* ── Amis ── */
const MyCode = () => {
  const { myProfile, setPhotoVisible, newCode } = useFriends();
  const [confirm, setConfirm] = useState(false);
  if (!myProfile) return null;
  const code = formatFriendCode(myProfile.friend_code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Code copié', { description: code });
    } catch {
      toast.message(code);
    }
  };
  return (
    <section className="mb-5 rounded-2xl bg-ui-fill/10 p-4" aria-label="Mon code d’ami">
      <p className="type-footnote font-semibold text-ui-label-2">Mon code d’ami</p>
      <div className="mt-1 flex items-center gap-2">
        <p className="flex-1 font-mono text-[1.625rem] font-semibold tracking-[0.12em]" aria-label={`Code ${code.split('').join(' ')}`}>{code}</p>
        <IconButton icon={Copy} label="Copier mon code" onClick={copy} />
        <IconButton icon={RefreshCw} label="Changer mon code" onClick={() => setConfirm(true)} />
      </div>
      <p className="mt-1 type-footnote text-ui-label-2">Donne-le à un ami : il pourra t’envoyer une demande.</p>
      <label className="mt-3 flex min-h-11 items-center justify-between gap-3 type-callout">
        <span>Montrer ma photo à mes amis</span>
        <ToggleSwitch
          checked={myProfile.show_avatar !== false}
          onCheckedChange={(v) => setPhotoVisible(v).catch((e) => toast.error('Réglage non enregistré', { description: friendlyError(e) }))}
          aria-label="Montrer ma photo à mes amis"
        />
      </label>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Changer ton code d’ami ?"
        description="L’ancien code ne fonctionnera plus. Tes amis actuels ne changent pas."
        confirmLabel="Changer le code"
        onConfirm={() => newCode().then(() => toast.success('Nouveau code créé')).catch((e) => toast.error('Impossible', { description: friendlyError(e) }))}
      />
    </section>
  );
};

const Friends = ({ onChat }) => {
  const { friends, incoming, outgoing, respond, remove, tiers } = useFriends();
  const [adding, setAdding] = useState(false);
  const act = (fn) => fn().catch((e) => toast.error('Action impossible', { description: friendlyError(e) }));
  return (
    <>
      <MyCode />
      <NotifyToggle />
      <ActionButton variant="primary" icon={UserPlus} className="mb-4" onClick={() => setAdding(true)}>
        Ajouter un ami
      </ActionButton>

      {incoming.length > 0 ? (
        <section className="mb-4" aria-label="Demandes reçues">
          <h3 className="px-2 pb-1 type-footnote font-semibold text-ui-label-2">Demandes reçues</h3>
          <ul>
            {incoming.map((r) => (
              <li key={r.friendship_id} className="flex min-h-[3.5rem] items-center gap-3 rounded-2xl px-2 py-1.5">
                <FriendAvatar name={r.display_name} url={r.avatar_url} size={44} />
                <span className="min-w-0 flex-1 truncate type-callout font-medium">{r.display_name}</span>
                <IconButton icon={X} label={`Refuser ${r.display_name}`} onClick={() => act(() => respond(r.friendship_id, false))} />
                <ActionButton variant="primary" icon={Check} onClick={() => act(() => respond(r.friendship_id, true))}>
                  Accepter
                </ActionButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {outgoing.length > 0 ? (
        <section className="mb-4" aria-label="Demandes envoyées">
          <h3 className="px-2 pb-1 type-footnote font-semibold text-ui-label-2">En attente de réponse</h3>
          <ul>
            {outgoing.map((r) => (
              <li key={r.friendship_id} className="flex min-h-[3.5rem] items-center gap-3 rounded-2xl px-2 py-1.5">
                <FriendAvatar name={r.display_name} url={r.avatar_url} size={44} />
                <span className="min-w-0 flex-1 truncate type-callout font-medium">{r.display_name}</span>
                <ActionButton variant="plain" onClick={() => act(() => remove(r.user_id))}>Annuler</ActionButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Mes amis">
        <h3 className="px-2 pb-1 type-footnote font-semibold text-ui-label-2">Mes amis · {friends.length}</h3>
        {friends.length === 0 ? (
          <EmptyState icon={Users} title="Pas encore d’ami" className="py-8">
            Ajoute un ami par son e-mail ou son code pour lui écrire et lui envoyer des cahiers.
          </EmptyState>
        ) : (
          <ul>
            {friends.map((f) => (
              <li key={f.user_id} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <Row onClick={() => onChat(f)} label={`Écrire à ${f.display_name}`}>
                    <FriendAvatar name={f.display_name} url={f.avatar_url} size={44} />
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span className="min-w-0 truncate type-callout font-medium">{f.display_name}</span>
                      <CrownBadge tier={tiers[f.user_id]} />
                    </span>
                    <Icon icon={MessageCircle} size="bar" className="text-ui-label-3" />
                  </Row>
                </div>
                <FriendMenu person={f} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <AddFriendDialog open={adding} onOpenChange={setAdding} />
    </>
  );
};

/* ── Reçus ── */
const CollabInvites = () => {
  const { invites, actions } = useCollab();
  const [busy, setBusy] = useState(null);
  if (!invites?.length) return null;
  return (
    <ul className="mb-3 space-y-1">
      {invites.map((i) => (
        <li key={i.id} className="rounded-2xl bg-ui-fill/10 p-3">
          <div className="flex items-center gap-3">
            <FriendAvatar name={i.inviter_name} url={i.inviter_avatar} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate type-callout font-semibold">{i.title}</p>
              <p className="truncate type-footnote text-ui-label-2">
                {i.inviter_name} t’invite à {i.role === 'editor' ? 'modifier ce cahier' : 'lire ce cahier'} · {formatMessageTime(i.created_at)}
              </p>
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <ActionButton
              variant="secondary"
              disabled={busy === i.id}
              onClick={async () => {
                setBusy(i.id);
                await actions.respond(i.id, false).catch(() => {});
                setBusy(null);
              }}
            >
              Refuser
            </ActionButton>
            <ActionButton
              variant="primary"
              icon={BookOpen}
              disabled={busy === i.id}
              onClick={async () => {
                setBusy(i.id);
                await actions.respond(i.id, true).catch(() => {});
                setBusy(null);
              }}
            >
              Rejoindre le cahier
            </ActionButton>
          </div>
        </li>
      ))}
    </ul>
  );
};

const Received = () => {
  const { inbox, people, acceptShare, declineShare } = useFriends();
  const { invites } = useCollab();
  const [busy, setBusy] = useState(null);
  if (inbox.length === 0 && invites?.length) return <CollabInvites />;
  if (inbox.length === 0) {
    return (
      <EmptyState icon={Inbox} title="Rien de reçu" className="py-10">
        Les cahiers que tes amis t’envoient arrivent ici. Tu choisis de les ajouter ou non à ta bibliothèque.
      </EmptyState>
    );
  }
  return (
    <>
    <CollabInvites />
    <ul className="space-y-1">
      {inbox.map((s) => {
        const from = people.get(s.sender_id);
        return (
          <li key={s.id} className="rounded-2xl bg-ui-fill/10 p-3">
            <div className="flex items-center gap-3">
              <FriendAvatar name={from?.display_name} url={from?.avatar_url} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate type-callout font-semibold">{s.title}</p>
                <p className="truncate type-footnote text-ui-label-2">
                  De {from?.display_name || 'un ami'} · {s.pages} {s.pages > 1 ? 'pages' : 'page'} · {formatMessageTime(s.created_at)}
                </p>
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <ActionButton variant="secondary" disabled={busy === s.id} onClick={() => declineShare(s)}>
                Refuser
              </ActionButton>
              <ActionButton
                variant="primary"
                icon={BookOpen}
                disabled={busy === s.id}
                onClick={async () => {
                  setBusy(s.id);
                  await acceptShare(s);
                  setBusy(null);
                }}
              >
                Ajouter à ma bibliothèque
              </ActionButton>
            </div>
          </li>
        );
      })}
    </ul>
    </>
  );
};

/**
 * Rubrique Amis de la bibliothèque : messages, amis (et demandes), cahiers reçus.
 * Paysage : liste à gauche, discussion à droite ; portrait : la liste, puis la discussion.
 */
const FriendsView = ({ initialTab }) => {
  const { enabled, ready, refreshAll, unreadMessages, incoming, inbox, friends, people } = useFriends();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('chat');
  const { invites: collabInvites } = useCollab();
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const [tab, setTab] = useState(initialTab || (inbox.length + (collabInvites?.length || 0) ? 'received' : 'messages'));
  const [chat, setChat] = useState(null);

  useEffect(() => {
    if (enabled) refreshAll();
  }, [enabled, refreshAll]);

  // Notification touchée : `?chat=<ami>` ouvre sa discussion, une fois la liste des amis arrivée.
  useEffect(() => {
    if (!wanted || !ready) return;
    const person = people.get(wanted);
    if (person?.status === 'accepted') {
      setTab('messages');
      setChat(person);
    }
    const next = new URLSearchParams(params);
    next.delete('chat');
    setParams(next, { replace: true });
  }, [wanted, ready, people]); // eslint-disable-line react-hooks/exhaustive-deps

  // Notification touchée : `?tab=friends` (demande d'ami) ou `?tab=received` (cahier, invitation).
  const wantedTab = params.get('tab');
  useEffect(() => {
    if (!wantedTab) return;
    if (['messages', 'friends', 'received'].includes(wantedTab)) {
      setTab(wantedTab);
      setChat(null);
    }
    const next = new URLSearchParams(params);
    next.delete('tab');
    setParams(next, { replace: true });
  }, [wantedTab]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled) return null;
  const items = [
    { id: 'messages', label: 'Messages', badge: unreadMessages },
    { id: 'friends', label: 'Amis', badge: incoming.length },
    { id: 'received', label: 'Reçus', badge: inbox.length + (collabInvites?.length || 0) },
  ];
  const openChat = (p) => {
    setTab('messages');
    setChat(p);
  };

  const list = (
    <div className="min-w-0">
      <Segments value={tab} onChange={setTab} items={items} />
      {!ready ? <p className="px-2 pb-3 type-footnote text-ui-label-3">Mise à jour…</p> : null}
      {tab === 'messages' && friends.length > 0 ? <NotifyCard /> : null}
      {tab === 'messages' ? <Conversations onOpen={setChat} goFriends={() => setTab('friends')} /> : null}
      {tab === 'friends' ? <Friends onChat={openChat} /> : null}
      {tab === 'received' ? <Received /> : null}
    </div>
  );
  const thread = chat ? (
    <ChatThread key={chat.user_id} person={chat} showBack={!wide} onBack={() => setChat(null)} />
  ) : (
    <EmptyState icon={MessageCircle} title="Choisis une discussion" className="h-full" />
  );

  if (wide) {
    return (
      <div className="grid h-[calc(100dvh-11rem)] min-h-[24rem] grid-cols-[22rem_minmax(0,1fr)] gap-6 px-6 pb-4">
        <div className="min-h-0 overflow-y-auto overscroll-contain pr-1">{list}</div>
        <div className="min-h-0">{thread}</div>
      </div>
    );
  }
  return (
    <div className="mx-auto h-[calc(100dvh-10rem)] w-full min-w-0 max-w-2xl sm:px-4 pb-4">
      {chat ? <div className="h-full">{thread}</div> : <div className="h-full overflow-y-auto overscroll-contain">{list}</div>}
    </div>
  );
};

export default FriendsView;
