import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowUp, Check, CheckCheck, ChevronLeft, Clock3, Info, Users } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useFriends } from '../../context/FriendsContext';
import { useAuth } from '../../context/AuthContext';
import { dayLabel, formatClock, friendlyError, presenceLabel, receiptOf } from '../../lib/friends/logic';
import IconButton from '../ui/icon-button';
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

/** Fil d'une discussion, à deux ou en groupe. `chat` : { id, isGroup }. */
const ChatThread = ({ chat, onBack, showBack, focusId, onOpenPerson }) => {
  const { user } = useAuth();
  const me = user?.id;
  const {
    threads, outbox, tiers, people, groups, members, presence, hasMore, openThread, closeThread, send, retry, discard, loadOlder,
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
  const scroller = useRef(null);
  const input = useRef(null);
  const stick = useRef(true); // en bas du fil : on y reste quand un message arrive
  const keep = useRef(null); // hauteur avant d'ajouter des messages plus anciens
  const messages = [...(threads[id] || []), ...(outbox[id] || [])];
  const last = messages[messages.length - 1];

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
    if (!focusId || !threads[id]?.length) return;
    const node = scroller.current?.querySelector(`[data-message="${focusId}"]`);
    if (node) {
      if (jumps.current === -1) return;
      jumps.current = -1;
      stick.current = false;
      node.scrollIntoView({ block: 'center' });
      setFlash(focusId);
      setTimeout(() => setFlash(null), 2000);
    } else if (jumps.current >= 0 && jumps.current < 20 && hasMore[id] && !loading) {
      jumps.current += 1;
      older();
    }
  }, [focusId, threads[id], hasMore[id], loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    stick.current = true;
    send(id, body, isGroup);
    input.current?.focus();
  };

  // La zone de saisie grandit avec le texte.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  const nameOf = (userId) => groupMembers?.find((m) => m.user_id === userId)?.display_name || people.get(userId)?.display_name || 'Ancien membre';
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
          const state = m.pending ? 'pending' : mine && !m.failed ? receiptOf(m, me, isGroup ? groupMembers || [] : null) : null;
          return (
            <React.Fragment key={m.client_id && mine ? m.client_id : m.id}>
              {day ? (
                <p className="my-3 flex justify-center">
                  <span className="rounded-full bg-ui-surface px-3 py-1 type-caption font-semibold text-ui-label-2 shadow-sm">{dayLabel(m.created_at)}</span>
                </p>
              ) : null}
              <div data-message={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start', starts ? 'mt-2' : 'mt-0.5')}>
                <div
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
                  <p className="whitespace-pre-wrap break-words type-body [overflow-wrap:anywhere]">
                    {m.body}
                    <span className="float-right ml-2 mt-1.5 inline-flex translate-y-0.5 items-center gap-1 text-[0.6875rem] leading-none text-ui-label-2">
                      <time dateTime={m.created_at}>{formatClock(m.created_at)}</time>
                      {state ? <Receipt state={state} /> : null}
                    </span>
                  </p>
                </div>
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

      <form onSubmit={submit} className="flex shrink-0 items-end gap-2 pt-2">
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
        <IconButton
          type="submit"
          icon={ArrowUp}
          label="Envoyer"
          disabled={!text.trim()}
          onPointerDown={(e) => e.preventDefault()} // le clavier du téléphone reste ouvert
          className="rounded-full bg-brand-600 text-white disabled:opacity-35"
        />
      </form>
      {isGroup ? <GroupInfoSheet open={info} onOpenChange={setInfo} groupId={id} onGone={onBack} onOpenPerson={onOpenPerson} /> : null}
    </section>
  );
};

export default ChatThread;
