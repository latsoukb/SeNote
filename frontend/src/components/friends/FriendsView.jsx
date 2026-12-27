import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Check, Copy, Inbox, MessageCircle, MessageSquarePlus, RefreshCw, Search, UserPlus, Users, UsersRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { useFriends } from '../../context/FriendsContext';
import { useCollab } from '../../context/CollabContext';
import { useMediaQuery, WIDE_LAYOUT_QUERY } from '../../hooks/useMediaQuery';
import { chatRows, fold, formatFriendCode, formatMessageTime, friendlyError } from '../../lib/friends/logic';
import { searchMessages } from '../../lib/friends/api';
import { useAuth } from '../../context/AuthContext';
import DisplayNameField from '../account/DisplayNameField';
import { GroupAvatar, NewChatSheet, NewGroupSheet } from './GroupSheets';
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

const Row = ({ onClick, children, label, selected }) => (
  <motion.button
    type="button"
    whileTap={{ scale: PRESS_SCALE + 0.04 }}
    transition={SPRING_PRESS}
    onClick={onClick}
    aria-label={label}
    aria-current={selected || undefined}
    className={cn(
      'flex min-h-[3.5rem] w-full select-none items-center gap-3 rounded-2xl px-2 py-1.5 text-left outline-none transition-colors active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500 [@media(hover:hover)]:hover:bg-ui-fill/10',
      selected && 'bg-ui-fill/15'
    )}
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
const Conversations = ({ onOpen, selected, goFriends }) => {
  const { user } = useAuth();
  const { conversations, people, groups, tiers, presence, friends } = useFriends();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState([]);
  const [sheet, setSheet] = useState(null); // 'chat' | 'group'
  const all = chatRows(conversations, people, groups, user?.id);
  const q = fold(query);
  const rows = q ? all.filter((r) => fold(r.name).includes(q)) : all;
  // Amis sans message encore : la recherche les trouve aussi.
  const others = q ? friends.filter((f) => fold(f.display_name).includes(q) && !all.some((r) => r.id === f.user_id)) : [];

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setFound([]);
      return undefined;
    }
    let dead = false;
    const timer = setTimeout(() => {
      searchMessages(text)
        .then((list) => !dead && setFound(list))
        .catch(() => !dead && setFound([]));
    }, 300);
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [query]);

  const title = (targetId, isGroup) => (isGroup ? groups.find((g) => g.id === targetId)?.name : people.get(targetId)?.display_name) || 'Discussion';

  return (
    <>
      <div className="mb-2 flex items-center gap-1">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Rechercher une discussion ou un message</span>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ui-label-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher"
            className="field-input min-h-11 w-full rounded-xl bg-ui-fill/15 pl-9 pr-3 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
          />
        </label>
        <IconButton icon={MessageSquarePlus} label="Nouvelle discussion" onClick={() => setSheet('chat')} />
        <IconButton icon={UsersRound} label="Nouveau groupe" onClick={() => setSheet('group')} />
      </div>

      {all.length === 0 && !q ? (
        <EmptyState icon={MessageCircle} title="Aucune discussion" className="py-10"
          action={friends.length
            ? <ActionButton variant="secondary" onClick={() => setSheet('chat')}>Écrire à un ami</ActionButton>
            : <ActionButton variant="secondary" onClick={goFriends}>Ajouter un ami</ActionButton>}>
          Écris à un ami ou crée un groupe. Seuls tes amis et les membres de tes groupes peuvent t’écrire.
        </EmptyState>
      ) : null}

      <ul className="space-y-0.5" aria-label="Discussions">
        {rows.map((r) => (
          <li key={r.id}>
            <Row onClick={() => onOpen({ id: r.id, isGroup: r.isGroup })} label={`Discussion ${r.isGroup ? 'du groupe' : 'avec'} ${r.name}${r.unread ? `, ${r.unread} non lus` : ''}`} selected={selected === r.id}>
              <span className="relative">
                {r.isGroup ? <GroupAvatar size={48} /> : <FriendAvatar name={r.name} url={r.avatar} size={48} />}
                {!r.isGroup && presence.get(r.id)?.online ? (
                  <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-[hsl(var(--ui-surface))]">
                    <span className="sr-only">en ligne</span>
                  </span>
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className={cn('min-w-0 truncate type-callout', r.unread ? 'font-bold' : 'font-semibold')}>{r.name}</span>
                    {!r.isGroup ? <CrownBadge tier={tiers[r.id]} /> : null}
                  </span>
                  <span className={cn('shrink-0 type-caption', r.unread ? 'font-semibold text-brand-700 dark:text-brand-300' : 'text-ui-label-3')}>{formatMessageTime(r.at)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={cn('min-w-0 flex-1 truncate type-footnote', r.unread ? 'font-medium text-ui-label' : 'text-ui-label-2')}>
                    {r.body == null ? 'Groupe créé' : `${r.fromMe ? 'Toi : ' : r.isGroup && r.sender ? `${r.sender} : ` : ''}${r.body}`}
                  </span>
                  {r.unread ? (
                    <span aria-hidden="true" className="min-w-5 shrink-0 rounded-full bg-brand-600 px-1.5 text-center type-caption font-bold leading-5 text-white">
                      {r.unread > 99 ? '99+' : r.unread}
                    </span>
                  ) : null}
                </span>
              </span>
            </Row>
          </li>
        ))}
        {others.map((f) => (
          <li key={f.user_id}>
            <Row onClick={() => onOpen({ id: f.user_id, isGroup: false })} label={`Écrire à ${f.display_name}`}>
              <FriendAvatar name={f.display_name} url={f.avatar_url} size={48} />
              <span className="min-w-0 flex-1 truncate type-callout font-semibold">{f.display_name}</span>
            </Row>
          </li>
        ))}
      </ul>

      {found.length ? (
        <section aria-label="Messages trouvés" className="mt-3">
          <h3 className="px-2 pb-1 type-footnote font-semibold text-ui-label-2">Messages</h3>
          <ul>
            {found.map((m) => (
              <li key={m.message_id}>
                <Row onClick={() => onOpen({ id: m.target_id, isGroup: m.is_group }, m.message_id)} label={`Message dans ${title(m.target_id, m.is_group)} : ${m.body}`}>
                  <span className="min-w-0 flex-1 px-1">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate type-footnote font-semibold">{title(m.target_id, m.is_group)}</span>
                      <span className="shrink-0 type-caption text-ui-label-3">{formatMessageTime(m.created_at)}</span>
                    </span>
                    <span className="line-clamp-2 type-footnote text-ui-label-2 [overflow-wrap:anywhere]">{m.body}</span>
                  </span>
                </Row>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {q && !rows.length && !others.length && !found.length ? <p className="px-2 py-6 text-center type-callout text-ui-label-2">Aucun résultat</p> : null}

      <NewChatSheet open={sheet === 'chat'} onOpenChange={(o) => setSheet(o ? 'chat' : null)} onPick={(f) => onOpen({ id: f.user_id, isGroup: false })} />
      <NewGroupSheet open={sheet === 'group'} onOpenChange={(o) => setSheet(o ? 'group' : null)} onCreated={(id) => onOpen({ id, isGroup: true })} />
    </>
  );
};

/* ── Amis ── */
const MyCode = () => {
  const { myProfile, setPhotoVisible, newCode, presenceVisible, setPresenceVisible, refreshAll } = useFriends();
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
      <DisplayNameField className="mb-4" onSaved={refreshAll} />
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
      <label className="flex min-h-11 items-center justify-between gap-3 type-callout">
        <span>Montrer quand je suis en ligne</span>
        <ToggleSwitch
          checked={presenceVisible}
          onCheckedChange={(v) => setPresenceVisible(v).catch((e) => toast.error('Réglage non enregistré', { description: friendlyError(e) }))}
          aria-label="Montrer quand je suis en ligne"
        />
      </label>
      {!presenceVisible ? <p className="type-footnote text-ui-label-2">Tu ne vois pas non plus quand tes amis sont en ligne.</p> : null}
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
  const { enabled, ready, refreshAll, unreadMessages, incoming, inbox, people, groups } = useFriends();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('chat');
  const wantedGroup = params.get('group');
  const { invites: collabInvites } = useCollab();
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const [tab, setTab] = useState(initialTab || (inbox.length + (collabInvites?.length || 0) ? 'received' : 'messages'));
  const [chat, setChat] = useState(null); // { id, isGroup, focusId }
  const navigate = useNavigate();
  const location = useLocation();
  const pushed = Boolean(location.state?.senoteChat);

  // Téléphone : la discussion prend tout l'écran, et le geste « retour » ramène à la liste.
  const wasPushed = useRef(false);
  useEffect(() => {
    if (wasPushed.current && !pushed) setChat(null);
    wasPushed.current = pushed;
  }, [pushed]);
  const opening = Boolean(wanted || wantedGroup || params.get('tab')); // adresse d'une notification, pas encore nettoyée
  useEffect(() => {
    if (chat && !wide && !pushed && !opening) navigate({ search: location.search }, { state: { senoteChat: true } });
  }, [chat?.id, wide, opening]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeChat = () => {
    if (pushed) navigate(-1);
    else setChat(null);
  };

  useEffect(() => {
    if (enabled) refreshAll();
  }, [enabled, refreshAll]);

  // Notification touchée : `?chat=<ami>` ou `?group=<groupe>` ouvre la discussion, une fois les listes arrivées.
  useEffect(() => {
    if (!(wanted || wantedGroup) || !ready) return;
    const next = new URLSearchParams(params);
    if (wantedGroup) {
      if (!groups.some((g) => g.id === wantedGroup)) return; // liste des groupes pas encore à jour
      setTab('messages');
      setChat({ id: wantedGroup, isGroup: true });
      next.delete('group');
    } else {
      if (people.get(wanted)?.status === 'accepted') {
        setTab('messages');
        setChat({ id: wanted, isGroup: false });
      }
      next.delete('chat');
    }
    setParams(next, { replace: true, state: location.state });
  }, [wanted, wantedGroup, ready, people, groups]); // eslint-disable-line react-hooks/exhaustive-deps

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
    setParams(next, { replace: true, state: location.state });
  }, [wantedTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ami retiré ou bloqué, groupe quitté (ici ou ailleurs) : sa discussion se ferme.
  const gone = chat && ready && !(chat.isGroup ? groups.some((g) => g.id === chat.id) : people.get(chat.id)?.status === 'accepted');
  useEffect(() => {
    if (!gone) return undefined;
    const timer = setTimeout(closeChat, 1500); // un groupe tout juste créé arrive avec un léger retard
    return () => clearTimeout(timer);
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled) return null;
  const items = [
    { id: 'messages', label: 'Messages', badge: unreadMessages },
    { id: 'friends', label: 'Amis', badge: incoming.length },
    { id: 'received', label: 'Reçus', badge: inbox.length + (collabInvites?.length || 0) },
  ];
  const openChat = (next, focusId) => {
    setTab('messages');
    setChat({ ...next, focusId });
  };
  const openPerson = (userId) => {
    if (people.get(userId)?.status === 'accepted') openChat({ id: userId, isGroup: false });
  };

  const list = (
    <div className="min-w-0">
      <Segments value={tab} onChange={setTab} items={items} />
      {!ready ? <p className="px-2 pb-3 type-footnote text-ui-label-3">Mise à jour…</p> : null}
      {tab === 'messages' ? <NotifyCard /> : null}
      {tab === 'messages' ? <Conversations onOpen={openChat} selected={chat?.id} goFriends={() => setTab('friends')} /> : null}
      {tab === 'friends' ? <Friends onChat={(p) => openChat({ id: p.user_id, isGroup: false })} /> : null}
      {tab === 'received' ? <Received /> : null}
    </div>
  );
  const thread = chat ? (
    <ChatThread
      key={`${chat.id}:${chat.focusId || ''}`}
      chat={chat}
      focusId={chat.focusId}
      showBack={!wide}
      onBack={closeChat}
      onOpenPerson={openPerson}
    />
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
    <div className="mx-auto h-[calc(100dvh-10rem)] w-full min-w-0 max-w-2xl px-3 pb-3 sm:px-4">
      <div className="h-full overflow-y-auto overscroll-contain">{list}</div>
      {chat
        ? createPortal(
            <div className="fixed inset-0 z-40 bg-ui-canvas text-ui-label">
              <div className="mx-auto h-[100dvh] max-w-2xl px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
                {thread}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
};

export default FriendsView;
