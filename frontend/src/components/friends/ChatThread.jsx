import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowUp, Ban, Check, CheckCheck, ChevronDown, ChevronLeft, Clock3, Copy, ImagePlus, Info, Loader2, Mic, Reply, Trash2, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useFriends } from '../../context/FriendsContext';
import { useAuth } from '../../context/AuthContext';
import { captionOf, dayLabel, formatClock, friendlyError, presenceLabel, quoteOf, receiptOf } from '../../lib/friends/logic';
import { preparePhoto } from '../../lib/friends/media';
import { ImageFileError } from '../../lib/imageFile';
import { formatSeconds } from '../../lib/audio/timeline';
import { useVoiceRecorder, voiceSupported } from '../../lib/senia/useVoiceRecorder';
import { useLongPress } from '../../hooks/useLongPress';
import ConfirmDialog from '../ui/confirm-dialog';
import Icon from '../ui/icon';
import IconButton from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { Photo, Voice } from './ChatMedia';
import FriendAvatar from './FriendAvatar';
import CrownBadge from '../CrownBadge';
import FriendMenu from './FriendActions';
import { GroupAvatar, GroupInfoSheet } from './GroupSheets';

/** Messages rapprochés du même auteur : une seule « queue » de bulle. */
const SAME_RUN_MS = 5 * 60 * 1000;
const NAME_COLORS = [
  'text-sky-700 dark:text-sky-300',
  'text-emerald-700 dark:text-emerald-300',
  'text-amber-700 dark:text-amber-300',
  'text-rose-700 dark:text-rose-300',
  'text-violet-700 dark:text-violet-300',
  'text-teal-700 dark:text-teal-300',
];
const colorOf = (id) => NAME_COLORS[[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % NAME_COLORS.length];

const RECEIPTS = {
  pending: [Clock3, 'En attente d’envoi', ''],
  sent: [Check, 'Envoyé', ''],
  delivered: [CheckCheck, 'Distribué', ''],
  read: [CheckCheck, 'Lu', 'text-sky-600 dark:text-sky-400'],
};
export const Receipt = ({ state, className }) => {
  const [Glyph, label, tone] = RECEIPTS[state];
  return (
    <span className={cn('inline-flex shrink-0', tone, className)}>
      <Glyph size={14} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
};

const VOICE_SECONDS = 300;
const VOICE_BITRATE = 32_000;

/** Bulle d'un message, avec son menu : appui long, clic droit (useLongPress), ou flèche au survol et au clavier. */
const Bubble = ({ className, actions, mine, children }) => {
  const [open, setOpen] = useState(false);
  const longPress = useLongPress(() => setOpen(true));
  if (!actions.length) return <div className={className}>{children}</div>;
  return (
    <div
      className={cn('group/bubble relative [-webkit-touch-callout:none] [@media(hover:none)]:select-none', className)}
    >
      <div {...longPress}>{children}</div>
      <Menu open={open} onOpenChange={setOpen}>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label="Actions du message"
            className={cn(
              'absolute top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ui-label-2 opacity-0 outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-brand-500 group-hover/bubble:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:pointer-events-none',
              mine ? 'right-full' : 'left-full'
            )}
          >
            <Icon icon={ChevronDown} size="menu" />
          </button>
        </MenuTrigger>
        <MenuContent align={mine ? 'end' : 'start'}>
          {actions.map(({ label, separate, ...a }) => (
            <React.Fragment key={label}>
              {separate ? <MenuSeparator /> : null}
              <MenuItem {...a}>{label}</MenuItem>
            </React.Fragment>
          ))}
        </MenuContent>
      </Menu>
    </div>
  );
};

/** Fil d'une discussion, à deux ou en groupe. `chat` : { id, isGroup }. */
const ChatThread = ({ chat, onBack, showBack, focusId, onOpenPerson }) => {
  const { user } = useAuth();
  const me = user?.id;
  const {
    threads, outbox, tiers, people, groups, members, presence, hasMore, openThread, closeThread, send, retry, discard, removeMessage, loadOlder,
  } = useFriends();
  const { id, isGroup } = chat;
  const person = isGroup ? null : people.get(id);
  const group = isGroup ? groups.find((g) => g.id === id) : null;
  const groupMembers = isGroup ? members[id] : null;
  const name = (isGroup ? group?.name : person?.display_name) || '';
  const [text, setText] = useState('');
  const [info, setInfo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [flash, setFlash] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [photo, setPhoto] = useState(null); // { blob, w, h, url }
  const [preparing, setPreparing] = useState(false);
  const [doomed, setDoomed] = useState(null);
  const [jump, setJump] = useState(null); // message cité à rejoindre
  const fileInput = useRef(null);
  const voice = useVoiceRecorder(VOICE_SECONDS, VOICE_BITRATE);
  const scroller = useRef(null);
  const input = useRef(null);
  const stick = useRef(true); // en bas du fil : on y reste quand un message arrive
  const keep = useRef(null); // hauteur avant d'ajouter des messages plus anciens
  const messages = [...(threads[id] || []), ...(outbox[id] || [])];
  const last = messages[messages.length - 1];
  const target = jump || focusId;

  useEffect(() => {
    openThread(id, isGroup);
    return closeThread;
  }, [id, isGroup, openThread, closeThread]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keep.current !== null) {
      el.scrollTop = el.scrollHeight - keep.current;
      keep.current = null;
    } else if (stick.current || (last?.sender_id === me && (last.pending || last.failed))) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, last?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clavier du téléphone qui s'ouvre : le dernier message reste visible.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const older = async () => {
    const first = threads[id]?.[0];
    if (!first || loading) return [];
    setLoading(true);
    try {
      keep.current = scroller.current.scrollHeight - scroller.current.scrollTop;
      return await loadOlder(id, isGroup, first.created_at);
    } catch (err) {
      keep.current = null;
      toast.error('Messages précédents indisponibles', { description: friendlyError(err) });
      return [];
    } finally {
      setLoading(false);
    }
  };

  // Résultat de recherche : on remonte jusqu'au message, puis on le signale.
  const jumps = useRef(0);
  useEffect(() => {
    if (!target || !threads[id]?.length) return;
    const node = scroller.current?.querySelector(`[data-message="${target}"]`);
    if (node) {
      if (jumps.current === -1) return;
      jumps.current = -1;
      stick.current = false;
      node.scrollIntoView({ block: 'center' });
      setFlash(target);
      setJump(null);
      setTimeout(() => setFlash(null), 2000);
    } else if (jumps.current >= 0 && jumps.current < 20 && hasMore[id] && !loading) {
      jumps.current += 1;
      older();
    }
  }, [target, threads[id], hasMore[id], loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body && !photo) return;
    setText('');
    post(body, photo ? { media: { kind: 'image', w: photo.w, h: photo.h }, blob: photo.blob } : {});
    clearPhoto();
    input.current?.focus();
  };

  async function post(body, extra) {
    stick.current = true;
    const replied = replyTo?.id || null;
    setReplyTo(null);
    try {
      await send(id, body, isGroup, { ...extra, replyTo: replied });
    } catch (err) {
      toast.error('Message non envoyé', { description: err?.name === 'LocalDbError' ? err.message : friendlyError(err) });
    }
  }

  function clearPhoto() {
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
  }
  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPreparing(true);
    try {
      const ready = await preparePhoto(file);
      clearPhoto();
      setPhoto({ ...ready, url: URL.createObjectURL(ready.blob) });
    } catch (err) {
      toast.error('Photo non ajoutée', { description: err instanceof ImageFileError ? err.message : 'Elle n’a pas pu être ouverte.' });
    } finally {
      setPreparing(false);
    }
  };

  const sendVoice = (result) => {
    if (!result) return;
    if (result.seconds < 1) {
      toast('Message vocal trop court');
      return;
    }
    post('', { media: { kind: 'voice', seconds: Math.round(result.seconds) }, blob: result.blob });
  };
  const startVoice = async () => {
    const error = await voice.start(sendVoice);
    if (error) toast.error('Micro indisponible', { description: error });
  };

  const actionsOf = (m) => {
    if (m.pending || m.failed || m.kind === 'deleted') return [];
    const words = m.kind === 'voice' ? '' : captionOf(m);
    return [
      {
        label: 'Répondre',
        icon: Reply,
        onSelect: () => {
          setReplyTo(m);
          setTimeout(() => input.current?.focus(), 50); // après la fermeture du menu
        },
      },
      ...(words
        ? [{ label: 'Copier', icon: Copy, onSelect: () => navigator.clipboard?.writeText(words).then(() => toast('Message copié'), () => toast.error('Copie impossible')) }]
        : []),
      ...(m.sender_id === me ? [{ label: 'Supprimer pour tous', icon: Trash2, destructive: true, separate: true, onSelect: () => setDoomed(m) }] : []),
    ];
  };

  // La zone de saisie grandit avec le texte.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  const nameOf = (userId) => (userId === me ? 'Toi' : otherName(userId));
  const otherName = (userId) => groupMembers?.find((m) => m.user_id === userId)?.display_name || people.get(userId)?.display_name || 'Ancien membre';
  const subtitle = isGroup
    ? groupMembers
      ? groupMembers.map((m) => (m.user_id === me ? 'Toi' : m.display_name)).join(', ')
      : `${group?.member_count || ''} membres`
    : presenceLabel(presence.get(id));

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={`Discussion ${isGroup ? 'du groupe' : 'avec'} ${name}`}>
      <header className="flex shrink-0 items-center gap-1 pb-2">
        {showBack ? <IconButton icon={ChevronLeft} label="Retour aux messages" onClick={onBack} /> : null}
        {isGroup ? <GroupAvatar size={40} /> : <FriendAvatar name={name} url={person?.avatar_url} size={40} />}
        <div className="ml-2 min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 type-headline">
            <span className="min-w-0 truncate">{name}</span>
            {!isGroup ? <CrownBadge tier={tiers[id]} /> : null}
          </h2>
          {subtitle ? (
            <p className={cn('truncate type-caption', subtitle === 'en ligne' ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-ui-label-2')}>
              {subtitle}
            </p>
          ) : null}
        </div>
        {isGroup ? (
          <IconButton icon={Info} label="Infos du groupe" onClick={() => setInfo(true)} className="text-ui-label-2" />
        ) : person ? (
          <FriendMenu person={person} onGone={onBack} />
        ) : null}
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        role="log"
        aria-label="Messages"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-2xl bg-ui-fill/10 px-2.5 py-3 sm:px-4"
      >
        {hasMore[id] ? (
          <div className="flex justify-center pb-2">
            <button type="button" onClick={older} disabled={loading} className="min-h-11 rounded-full bg-ui-surface px-4 type-footnote font-semibold text-ui-label-2">
              {loading ? 'Chargement…' : 'Messages précédents'}
            </button>
          </div>
        ) : null}
        {messages.length === 0 ? (
          <p className="px-4 py-10 text-center type-callout text-ui-label-2">
            {isGroup ? (
              <span className="inline-flex flex-col items-center gap-2"><Users aria-hidden="true" />Écris le premier message du groupe.</span>
            ) : (
              `Dis bonjour à ${name}. Seuls vous deux voyez cette discussion.`
            )}
          </p>
        ) : null}
        {messages.map((m, i) => {
          const mine = m.sender_id === me;
          const prev = messages[i - 1];
          const day = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at);
          const starts = day || prev.sender_id !== m.sender_id || Date.parse(m.created_at) - Date.parse(prev.created_at) > SAME_RUN_MS;
          const quoted = m.reply_to ? (threads[id] || []).find((x) => x.id === m.reply_to) : null;
          const state = m.kind === 'deleted' ? null : m.pending ? 'pending' : mine && !m.failed ? receiptOf(m, me, isGroup ? groupMembers || [] : null) : null;
          return (
            <React.Fragment key={m.client_id && mine ? m.client_id : m.id}>
              {day ? (
                <p className="my-3 flex justify-center">
                  <span className="rounded-full bg-ui-surface px-3 py-1 type-caption font-semibold text-ui-label-2 shadow-sm">{dayLabel(m.created_at)}</span>
                </p>
              ) : null}
              <div data-message={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start', starts ? 'mt-2' : 'mt-0.5')}>
                <Bubble
                  mine={mine}
                  actions={actionsOf(m)}
                  className={cn(
                    'max-w-[85%] rounded-[1.15rem] px-3 py-1.5 shadow-[0_1px_1px_rgb(0_0_0/0.08)] transition-shadow sm:max-w-[75%]',
                    mine ? 'bg-brand-100 text-ui-label dark:bg-brand-900' : 'bg-ui-surface text-ui-label dark:bg-white/10',
                    starts && (mine ? 'rounded-tr-[0.3rem]' : 'rounded-tl-[0.3rem]'),
                    flash === m.id && 'ring-2 ring-brand-500'
                  )}
                >
                  {isGroup && !mine && starts ? (
                    <button
                      type="button"
                      onClick={() => onOpenPerson?.(m.sender_id)}
                      className={cn('block max-w-full truncate type-footnote font-semibold', colorOf(m.sender_id))}
                    >
                      {nameOf(m.sender_id)}
                    </button>
                  ) : null}
                  {m.reply_to ? (
                    <button
                      type="button"
                      onClick={() => {
                        jumps.current = 0;
                        setJump(m.reply_to);
                      }}
                      className="mb-1 mt-0.5 block w-full min-w-32 rounded-lg border-l-[3px] border-brand-600 bg-ui-fill/15 px-2.5 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-brand-400"
                    >
                      {quoted ? <span className="block truncate type-caption font-semibold">{nameOf(quoted.sender_id)}</span> : null}
                      <span className="line-clamp-2 type-footnote text-ui-label-2 [overflow-wrap:anywhere]">{quoteOf(quoted)}</span>
                    </button>
                  ) : null}
                  {m.kind === 'image' ? <div className="mb-1 mt-1"><Photo message={m} author={nameOf(m.sender_id)} /></div> : null}
                  {m.kind === 'voice' ? <Voice message={m} author={nameOf(m.sender_id)} /> : null}
                  <p className="whitespace-pre-wrap break-words type-body [overflow-wrap:anywhere]">
                    {m.kind === 'deleted' ? (
                      <span className="italic text-ui-label-2"><Ban size={14} aria-hidden="true" className="mr-1.5 inline align-[-2px]" />{m.body}</span>
                    ) : m.kind === 'voice' ? null : (
                      captionOf(m)
                    )}
                    <span className="float-right ml-2 mt-1.5 inline-flex translate-y-0.5 items-center gap-1 text-[0.6875rem] leading-none text-ui-label-2">
                      <time dateTime={m.created_at}>{formatClock(m.created_at)}</time>
                      {state ? <Receipt state={state} /> : null}
                    </span>
                  </p>
                </Bubble>
              </div>
              {m.failed ? (
                <div className="flex items-center justify-end gap-1 type-caption text-ui-destructive">
                  <AlertCircle size={14} aria-hidden="true" />
                  <span>Non envoyé</span>
                  <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => retry(m.client_id)}>Réessayer</button>
                  <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => discard(m.client_id)}>Supprimer</button>
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>

      {replyTo ? (
        <div className="mt-2 flex shrink-0 items-center gap-2 rounded-2xl bg-ui-fill/15 pl-3">
          <div className="min-w-0 flex-1 border-l-[3px] border-brand-600 py-1.5 pl-2.5 dark:border-brand-400">
            <p className="truncate type-caption font-semibold">Réponse à {replyTo.sender_id === me ? 'ton message' : nameOf(replyTo.sender_id)}</p>
            <p className="truncate type-footnote text-ui-label-2">{quoteOf(replyTo)}</p>
          </div>
          <IconButton icon={X} label="Ne pas répondre à ce message" onClick={() => setReplyTo(null)} />
        </div>
      ) : null}
      {photo ? (
        <div className="mt-2 flex shrink-0 items-center gap-3 rounded-2xl bg-ui-fill/15 p-2">
          <img src={photo.url} alt="À envoyer" className="h-16 w-16 rounded-xl object-cover" />
          <p className="min-w-0 flex-1 type-footnote text-ui-label-2">Ajoute une légende si tu veux, puis envoie.</p>
          <IconButton icon={X} label="Retirer la photo" onClick={clearPhoto} />
        </div>
      ) : null}
      {voice.recording ? (
        <div className="flex shrink-0 items-center gap-2 pt-2">
          <IconButton icon={Trash2} label="Annuler le message vocal" onClick={() => voice.stop(false)} className="text-ui-destructive" />
          <p role="status" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[1.375rem] bg-ui-fill/15 px-4 type-callout">
            <Mic size={18} aria-hidden="true" className="text-ui-destructive" />
            <span className="truncate">Enregistrement</span>
            <span className="ml-auto tabular-nums">{formatSeconds(voice.seconds)}</span>
          </p>
          <IconButton icon={ArrowUp} label="Envoyer le message vocal" onClick={() => voice.stop(true).then(sendVoice)} className="rounded-full bg-brand-600 text-white" />
        </div>
      ) : (
      <form onSubmit={submit} className="flex shrink-0 items-end gap-1.5 pt-2">
        <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pickPhoto} />
        <IconButton icon={preparing ? Loader2 : ImagePlus} label="Joindre une photo" disabled={preparing} onClick={() => fileInput.current?.click()} className="text-ui-label-2" />
        <label className="sr-only" htmlFor="chat-input">Message</label>
        <textarea
          ref={input}
          id="chat-input"
          value={text}
          rows={1}
          maxLength={2000}
          placeholder="Message"
          enterKeyHint="enter"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(hover: hover)').matches) submit(e);
          }}
          className="field-input min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] bg-ui-fill/15 px-4 py-2.5 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
        />
        {!text.trim() && !photo && voiceSupported() ? (
          <IconButton icon={Mic} label="Enregistrer un message vocal" onClick={startVoice} className="text-ui-label-2" />
        ) : (
        <IconButton
          type="submit"
          icon={ArrowUp}
          label="Envoyer"
          disabled={!text.trim() && !photo}
          onPointerDown={(e) => e.preventDefault()} // le clavier du téléphone reste ouvert
          className="rounded-full bg-brand-600 text-white disabled:opacity-35"
        />
        )}
      </form>
      )}
      <ConfirmDialog
        open={Boolean(doomed)}
        onOpenChange={(o) => !o && setDoomed(null)}
        title="Supprimer ce message pour tous ?"
        description="Il disparaît de la discussion. « Message supprimé » reste à sa place."
        confirmLabel="Supprimer"
        onConfirm={() => {
          const m = doomed;
          setDoomed(null);
          removeMessage(id, m, isGroup).catch((err) => toast.error('Message non supprimé', { description: friendlyError(err) }));
        }}
      />
      {isGroup ? <GroupInfoSheet open={info} onOpenChange={setInfo} groupId={id} onGone={onBack} onOpenPerson={onOpenPerson} /> : null}
    </section>
  );
};

export default ChatThread;
